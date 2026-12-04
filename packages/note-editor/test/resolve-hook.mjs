// src/ 里的相对导入普遍省略扩展名（`from './nodes'`），因为 webpack 会补。
// Node 的 ESM 解析器不补，而且 --experimental-specifier-resolution 在 Node 20 之后
// 已被移除，所以要在 Node 里直接对 src/ 跑单元测试，就得自己补这一段。
//
// 只用 resolve 钩子，不用 load 钩子 -- 注册同步 load 钩子会把 node_modules 里的
// CJS require 也拖进钩子链，导致 jsdom 在链接阶段报 ERR_VM_MODULE_LINK_FAILURE。
// 所以 .ftl 也在 resolve 阶段重定向到桩文件，而不是在 load 阶段伪造内容。
import { registerHooks } from 'node:module';

const CANDIDATE_SUFFIXES = ['.js', '.mjs', '/index.js'];
const FTL_STUB = new URL('./ftl-stub.js', import.meta.url).href;

registerHooks({
	resolve(specifier, context, nextResolve) {
		// 只处理 src/ 里的相对导入，绝不碰 node_modules
		let parent = context.parentURL || '';
		let isOurSource = parent.includes('/src/') && !parent.includes('/node_modules/');
		if (!isOurSource || !specifier.startsWith('.')) {
			return nextResolve(specifier, context);
		}

		if (specifier.endsWith('.ftl')) {
			return { url: FTL_STUB, format: 'module', shortCircuit: true };
		}

		// 已经带扩展名的走正常路径
		if (/\.[a-z]+$/i.test(specifier)) {
			return nextResolve(specifier, context);
		}

		for (let suffix of CANDIDATE_SUFFIXES) {
			try {
				return nextResolve(specifier + suffix, context);
			}
			catch (_) {
				// 试下一个后缀
			}
		}
		return nextResolve(specifier, context);
	}
});
