// webpack 用 loader 把 .ftl 变成模块，Node 不认这个扩展名。
// 单元测试关心 schema 与插件逻辑，不关心本地化文本，所以解析阶段重定向到这个空壳。
// 见 test/resolve-hook.mjs。
export default '';
