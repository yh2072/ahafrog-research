general-sentence-separator = { "" }
general-key-control = Control
general-key-shift = Shift
general-key-alt = Alt
general-key-option = Option
general-key-command = Command
option-or-alt =
    { PLATFORM() ->
        [macos] { general-key-option }
       *[other] { general-key-alt }
    }
command-or-control =
    { PLATFORM() ->
        [macos] { general-key-command }
       *[other] { general-key-control }
    }
return-or-enter =
    { PLATFORM() ->
        [macos] Return
       *[other] Enter
    }
delete-or-backspace =
    { PLATFORM() ->
        [macos] Delete
       *[other] Backspace
    }
-os-name =
    { PLATFORM() ->
        [macos] macOS
        [windows] Windows
       *[other] Linux
    }
general-print = 打印
general-remove = 移除
general-add = 添加
general-remind-me-later = 稍后提醒我
general-dont-ask-again = 不再询问
general-choose-file = 选择文件…
general-open-settings = 打开设置
general-settings = 设置…
general-help = 帮助
general-tag = 标签
general-got-it = 好的
general-done = 完成
general-view-troubleshooting-instructions = 查看故障排除说明
general-go-back = 返回
general-accept = 接受
general-cancel = 取消
cancel-button =
    .label = { general-cancel }
general-show-in-library = 在文献库中显示
general-restartApp = 重启 { -app-name }
general-restartInTroubleshootingMode = 以故障排除模式重启
general-save = 保存
general-clear = 清空
clear-button =
    .label = { general-clear }
general-update = 更新
general-back = 后退
general-edit = 编辑
general-cut = 剪切
general-copy = 复制
general-paste = 粘贴
general-find = 查找
general-delete = 删除
general-insert = 插入
general-and = 和
general-et-al = 等
general-previous = 前一页
general-next = 下一步
general-learn-more = 了解更多
general-more-information = 更多信息
general-warning = 警告
general-type-to-continue = 输入 “{ $text }” 以继续
general-continue = 继续
general-red = 红色
general-orange = 橙色
general-yellow = 黄色
general-green = 绿色
general-teal = 青色
general-blue = 蓝色
general-purple = 紫色
general-magenta = 洋红色
general-violet = 紫罗兰色
general-maroon = 深红色
general-gray = 灰色
general-black = 黑色
general-loading = 加载中…
db-checking-integrity = Checking database integrity…
db-repairing = Repairing database…
citation-style-label = 参考文献样式:
language-label = 语言：
menu-custom-group-submenu =
    .label = 更多选项…
menu-file-show-in-finder =
    .label = 在访达中显示
menu-file-show-file =
    .label = 打开文件目录
menu-file-show-files =
    .label = 打开文件目录
menu-print =
    .label = { general-print }
menu-density =
    .label = 密度
add-attachment = 添加附件
new-note = 新建笔记
menu-add-by-identifier =
    .label = 根据标识符新增...
menu-add-attachment =
    .label = { add-attachment }
menu-add-standalone-file-attachment =
    .label = 添加文件...
menu-add-standalone-linked-file-attachment =
    .label = 添加文件链接...
menu-add-child-file-attachment =
    .label = 附加文件...
menu-add-child-linked-file-attachment =
    .label = 附加文件链接…
menu-add-child-linked-url-attachment =
    .label = 附加网页链接...
menu-new-note =
    .label = { new-note }
menu-new-standalone-note =
    .label = 新建独立笔记
menu-new-item-note =
    .label = 新建条目笔记
menu-restoreToLibrary =
    .label = 还原到文库中
menu-deletePermanently =
    .label = 永久删除…
menu-tools-plugins =
    .label = 插件
menu-view-columns-move-left =
    .label = 将列移至左侧
menu-view-columns-move-right =
    .label = 将列移至右侧
menu-view-hide-context-annotation-rows =
    .label = 隐藏不匹配的注释
menu-view-note-font-size =
    .label = 笔记字体大小
menu-view-note-tab-font-size =
    .label = 笔记标签页字体大小
menu-show-tabs-menu =
    .label = 显示标签页列表
menu-edit-copy-annotation =
    .label =
        { $count ->
           *[other] 复制 { $count } 个注释
        }
main-window-command =
    .label = 文献库
main-window-key =
    .key = L
zotero-toolbar-tabs-menu =
    .tooltiptext = 列出所有标签页
filter-collections = 筛选分类
zotero-collections-search =
    .placeholder = { filter-collections }
zotero-collections-search-btn =
    .tooltiptext = { filter-collections }
zotero-tabs-menu-filter =
    .placeholder = 搜索标签页
zotero-tabs-menu-close-button =
    .title = 关闭标签页
zotero-toolbar-tabs-scroll-forwards =
    .title = 向前滚动
zotero-toolbar-tabs-scroll-backwards =
    .title = 往回滚动
toolbar-add-attachment =
    .tooltiptext = { add-attachment }
recently-read = 最近阅读
collections-menu-show-recently-read =
    .label = 显示 { recently-read }
item-menu-remove-from-recently-read =
    .label = 从 { recently-read } 中移除…
items-section-collections-selected =
    { $count ->
       *[other] 已选择 { $count } 个分类
    }
items-section-searches-selected =
    { $count ->
       *[other] 已选择 { $count } 个已保存搜索
    }
items-section-sources-selected =
    { $count ->
       *[other] 已选择 { $count } 个来源
    }
items-section-library-collections =
    { $count ->
       *[other] { $library } (已选择 { $count } 个分类)
    }
items-section-library-searches =
    { $count ->
       *[other] { $library } (已选择 { $count } 个已保存搜索)
    }
items-section-library-sources =
    { $count ->
       *[other] { $library } (已选择 { $count } 个来源)
    }
items-section-library-recently-read = { $library } ({ recently-read })
items-section-library = { $library }
collections-menu-rename =
    .label = 重命名
edit-saved-search = 编辑已保存搜索
collections-menu-edit-search =
    .label = 编辑搜索
collections-menu-duplicate-search =
    .label = 重复搜索
collections-menu-move-collection =
    .label = 移动到
collections-menu-copy-collection =
    .label = 复制到
collections-menu-export =
    .label = 导出…
collections-menu-generate-report =
    .label = 生成报告…
collections-menu-create-bibliography =
    .label = 创建参考文献表…
collections-menu-unsubscribe =
    .label = 退订…
collections-menu-delete =
    .label =
        { $count ->
           *[other] 删除分类…
        }
collections-menu-delete-with-items =
    .label =
        { $count ->
           *[other] 删除分类和条目…
        }
collections-menu-delete-search =
    .label =
        { $count ->
           *[other] 删除搜索…
        }
collections-delete-title =
    { $count ->
       *[other] 删除分类
    }
collections-delete-message =
    { $count ->
       *[other] 您确定要删除 { $count } 个分类吗？
    }
collections-delete-keep-items =
    { $count ->
       *[other] 这些分类中的条目不会被删除。
    }
collections-delete-with-items-title =
    { $count ->
       *[other] 删除分类和条目
    }
collections-delete-with-items-message =
    { $count ->
       *[other] 您确定要删除 { $count } 个分类并删除其中所有条目吗？
    }
collections-delete-search-title =
    { $count ->
       *[other] 删除搜索
    }
collections-delete-search-message =
    { $count ->
       *[other] 您确定要删除 { $count } 个搜索吗？
    }
item-creator-moveDown =
    .label = 下移
item-creator-moveToTop =
    .label = 移动到顶端
item-creator-moveUp =
    .label = 上移
item-menu-viewAttachment =
    .label =
        打开 { $numAttachments ->
            [one]
                { $attachmentType ->
                    [pdf] PDF
                    [epub] EPUB
                    [snapshot] 网页快照
                    [note] 笔记
                   *[other] 附件
                }
           *[other]
                { $attachmentType ->
                    [pdf] PDF
                    [epub] EPUB
                    [snapshot] 网页快照
                    [note] 笔记
                   *[other] 附件
                }
        } { $openIn ->
            [tab] 到新标签页
            [window] 到新窗口
           *[other] { "" }
        }
item-menu-add-file =
    .label = 文件
item-menu-studio-deck =
    .label = Studio…
item-menu-studio-open =
    .label = 在Studio中打开
studio-pane-settings = 生成设置
studio-chat-empty = 描述要改的内容，或在预览上使用评论 / 手改样式。
studio-constraints-summary = 约束 · { $count }
studio-kind-label = 产出类型
studio-framework-label = HTML 框架
studio-mode-comment = 圈选评论
studio-mode-inspect = 手改样式
studio-tweaks = 微调
studio-slide-prev = 上一页
studio-slide-next = 下一页
studio-brief-input =
    .placeholder = 添加一条提示词约束…
studio-brief-add =
    .label = 添加
studio-chat-input =
    .placeholder = 告诉Studio要改什么…
studio-chat-send = 发送
studio-chat-cancel = 取消
studio-workspace-cancel = 取消
studio-regenerate = 应用 / 重新生成
studio-composer-input =
    .placeholder = 对选中元素写评论…
studio-composer-submit = 保存评论
studio-inspect-font-size = 字号
studio-inspect-line-height = 行高
studio-inspect-color = 颜色
studio-inspect-commit = 记录样式
studio-skill-label = 技能
studio-craft-label = Craft 规则包
studio-prompt-label = 提示词模板
studio-ds-label = 设计系统
studio-export-pptx = 导出 PPTX
studio-edit-slides = 在幻灯片中编辑
studio-edit-slides-busy = 正在生成可编辑幻灯片…
studio-edit-slides-done = 已在项目里打开为可编辑幻灯片
studio-edit-slides-no-project = 请先把这个设计放进项目：幻灯片会存到项目的 office 文件夹里。
studio-export-html = 导出 HTML
studio-send-canvas-page = 发送到画布
studio-send-canvas-sending = 正在发送到画布…
studio-send-canvas-done = 已在画布（页面）中打开
item-menu-add-linked-file =
    .label = 链接的文件
item-menu-add-url =
    .label = 网页链接
item-menu-change-parent-item =
    .label = 改变上级条目...
item-menu-relate-items =
    .label = 关联条目
view-online = 在线查看
item-menu-option-view-online =
    .label = { view-online }
item-button-view-online =
    .tooltiptext = { view-online }
file-renaming-file-renamed-to = 文件已重命名为 { $filename }
itembox-button-options =
    .tooltiptext = 打开上下文菜单
itembox-button-merge =
    .aria-label = 选择 { $field } 字段的版本
create-parent-intro = 输入一个 DOI, ISBN, PMID, arXiv ID, 或 ADS Bibcode 来识别这个文件：
reader-use-dark-mode-for-content =
    .label = 使用深色模式显示文档内容
update-updates-found-intro-minor = { -app-name } 有可用更新：
update-updates-found-desc = 建议尽快更新。
import-window =
    .title = 导入
import-where-from = 您想从哪里导入？
import-online-intro-title = 介绍
import-source-file =
    .label = 文件（BibTeX、RIS、Zotero RDF 等）
import-source-folder =
    .label = 一个存放 PDF 及其他文件的文件夹
import-source-online =
    .label = { $targetApp } 在线导入
import-options = 选项
import-importing = 导入…
import-create-collection =
    .label = 将导入的分类和条目放入新分类
import-recreate-structure =
    .label = 将文件夹结构重建为分类
import-fileTypes-header = 要导入的文件类型：
import-fileTypes-pdf =
    .label = PDF
import-fileTypes-other =
    .placeholder = 其他文件模式，以逗号分隔（例如，*.jpg,*.png）
import-file-handling = 文件处理
import-file-handling-store =
    .label = 将文件复制到 { -app-name } 存储文件夹
import-file-handling-link =
    .label = 链接到文件的原始位置
import-fileHandling-description = { -app-name } 无法同步链接的文件。
import-online-new =
    .label = 仅下载新条目，不更新之前已导入的条目
import-mendeley-username = 用户名
import-mendeley-password = 密码
general-error = 错误
file-interface-import-error = 导入所选文件时发生错误。请确保此文件有效，然后再试一次。
file-interface-import-complete = 导入完成
file-interface-items-were-imported =
    { $numItems ->
        [0] 没有导入任何条目
        [one] 已导入 1 个条目
       *[other] 已导入 { $numItems } 个条目
    }
file-interface-items-were-relinked =
    { $numRelinked ->
        [0] 没有重新链接任何条目
        [one] 已重新链接 1 个条目
       *[other] 已重新链接 { $numRelinked } 个条目
    }
import-mendeley-encrypted = 无法读取所选的 Mendeley 数据库，可能是因为它已加密。请参阅<a data-l10n-name="mendeley-import-kb">如何将 Mendeley 库导入 AhaFrog-Research？</a>了解更多信息。
file-interface-import-error-translator = 使用“{ $translator }”导入所选文件时发生错误。请确保该文件有效，然后重试。
import-online-intro = 在下一步中，您需要登录 { $targetAppOnline } 并授予 { -app-name } 访问权限。这是将您的 { $targetApp } 库导入到 { -app-name } 所必需的。
import-online-intro2 = { -app-name } 永远不会知道或存储您的 { $targetApp } 密码。
import-online-form-intro = 请输入您登录 { $targetAppOnline } 的凭据。这是将您的 { $targetApp } 库导入到 { -app-name } 所必需的。
import-online-wrong-credentials = 登录 { $targetApp } 失败。请重新输入凭据并重试。
import-online-blocked-by-plugin = 安装了 { $plugin } 后导入无法继续。请禁用此插件并重试。
import-online-relink-only =
    .label = 重新链接 Mendeley 桌面程序参考文献
import-online-relink-kb = { general-more-information }
import-online-connection-error = { -app-name } 无法连接到 { $targetApp }。请检查您的网络连接并重试。
tab-title-multiple-collections = 多个
items-table-cell-notes =
    .aria-label =
        { $count ->
           *[other] { $count } 个笔记
        }
items-column-added-by = 创建人
items-column-modified-by = 修改人
items-column-last-read = 最后阅读时间
report-error =
    .label = 报告软件缺陷…
rtfScan-wizard =
    .title = RTF 扫描
rtfScan-introPage-description = { -app-name } 可以自动提取和重新格式化引注，并将参考文献表插入 RTF 文件中。目前它支持以下格式的引注：
rtfScan-introPage-description2 = 如要开始，请选择 RTF 输入文件和输出文件：
rtfScan-input-file = 输入文件：
rtfScan-output-file = 输出文件：
rtfScan-no-file-selected = 未选定文件
rtfScan-choose-input-file =
    .label = { general-choose-file }
    .aria-label = 选择输入文件
rtfScan-choose-output-file =
    .label = { general-choose-file }
    .aria-label = 选择输出文件
rtfScan-intro-page = 介绍
rtfScan-scan-page = 扫描引注
rtfScan-scanPage-description = { -app-name } 正在扫描您的文档以查找引文。请耐心等待。
rtfScan-citations-page = 校验已引用的条目
rtfScan-citations-page-description = 请核查下面的已识别引文列表，以确保 { -app-name } 正确选择了相应的条目。在继续下一步之前，必须解决任何未映射或不明确的引用。
rtfScan-style-page = 文档格式化
rtfScan-format-page = 格式化引注
rtfScan-format-page-description = { -app-name } 正在处理及格式化你的 RTF 文件。请耐心等待。
rtfScan-complete-page = RTF 扫描完成
rtfScan-complete-page-description = 您的文档扫描和处理完成。请检查确保其格式正确。
rtfScan-action-find-match =
    .title = 选择匹配的条目
rtfScan-action-accept-match =
    .title = 接受这次匹配
runJS-title = 执行 JavaScript
runJS-editor-label = 代码：
runJS-run = 执行
runJS-help = { general-help }
runJS-completed = 成功完成
runJS-result =
    { $type ->
        [async] 返回值：
       *[other] 结果：
    }
runJS-run-async = 作为异步函数执行
bibliography-window =
    .title = { -app-name } - 创建引注/参考文献表
bibliography-style-label = { citation-style-label }
bibliography-locale-label = { language-label }
bibliography-displayAs-label = 引注显示为:
bibliography-advancedOptions-label = 高级选项
bibliography-outputMode-label = 输出模式:
bibliography-outputMode-citations =
    .label =
        { $type ->
            [citation] 引注
            [note] 笔记
           *[other] 引注
        }
bibliography-outputMode-bibliography =
    .label = 参考文献表
bibliography-outputMethod-label = 输出方法:
bibliography-outputMethod-saveAsRTF =
    .label = 另存为 RTF
bibliography-outputMethod-saveAsHTML =
    .label = 另存为 HTML
bibliography-outputMethod-copyToClipboard =
    .label = 复制到剪切板
bibliography-outputMethod-print =
    .label = 打印
bibliography-manageStyles-label = 管理样式…
styleEditor-locatorType =
    .aria-label = 定位符类型
styleEditor-locatorInput = 定位符输入
styleEditor-citationStyle = { citation-style-label }
styleEditor-locale = { language-label }
styleEditor-editor =
    .aria-label = 样式编辑器
styleEditor-preview =
    .aria-label = 预览
publications-intro-page = 我的出版物
publications-intro = 你添加到我的出版物的条目将在 research.ahafrog.com 上你的个人主页上显示。如果你选择加入附件，这些文件将在你指定的许可下向公众开放下载。请仅添加你自己创建的论文，并仅上传你有权并愿意分享的文件。
publications-include-checkbox-files =
    .label = 包括文件
publications-include-checkbox-notes =
    .label = 包括笔记
publications-include-adjust-at-any-time = 您随时可以在“我的出版物”中调整要显示什么。
publications-intro-authorship =
    .label = 是我创作的作品。
publications-intro-authorship-files =
    .label = 我是作品的作者，并且我有权向大众分发内含的文件。
publications-sharing-page = 选择您的作品的分享方式
publications-sharing-keep-rights-field =
    .label = 保留现有的版权字段
publications-sharing-keep-rights-field-where-available =
    .label = 尽可能保留现有的版权字段
publications-sharing-text = 您可以保留对作品的所有权利，可以在知识共享许可下发布，也可以发布于公有领域。在所有情况下，这些作品都可以通过 research.ahafrog.com 公开获得。
publications-sharing-prompt = 您想允许他人共享您的作品吗？
publications-sharing-reserved =
    .label = 不，仅允许 research.ahafrog.com 发布我的作品
publications-sharing-cc =
    .label = 是的，使用“知识共享”许可协议
publications-sharing-cc0 =
    .label = 是的，将我的作品发布在公有领域
publications-license-page = 选择一个知识共享许可
publications-choose-license-text = 知识共享许可协议允许其他人在保持适当声明的前提下复制和重新分发您的作品。可以在下面指定其他条件。
publications-choose-license-adaptations-prompt = 是否允许分享您的作品的衍生版本？
publications-choose-license-yes =
    .label = 是
    .accesskey = Y
publications-choose-license-no =
    .label = 否
    .accesskey = 无
publications-choose-license-sharealike =
    .label = 可以，只要其他人以相同协议共享
    .accesskey = S
publications-choose-license-commercial-prompt = 允许你的作品被商用吗？
publications-buttons-add-to-my-publications =
    .label = 添加到我的出版物
publications-buttons-next-sharing =
    .label = 下一步：分享
publications-buttons-next-choose-license =
    .label = 选择许可协议
licenses-cc-0 = CC0 1.0 通用公有领域贡献
licenses-cc-by = 知识共享 署名 4.0 国际许可协议
licenses-cc-by-nd = 知识共享 署名-禁止演绎 4.0 国际许可协议
licenses-cc-by-sa = 知识共享 署名-相同方式共享 4.0 国际许可协议
licenses-cc-by-nc = 知识共享 署名-非商业性使用 4.0 国际许可协议
licenses-cc-by-nc-nd = 知识共享 署名-非商业性使用-禁止演绎 4.0 国际许可协议
licenses-cc-by-nc-sa = 知识共享 署名-非商业性使用-相同方式共享 4.0 国际许可协议
licenses-cc-more-info = 在将您的作品以知识共享协议许可之前，请确保您已阅读 <a data-l10n-name="license-considerations">许可方注意事项</a>。请注意，即使您后来选择不同的条款或停止发布作品，您之前允许的许可也无法撤销。
licenses-cc0-more-info = 在将 CC0 应用于您的作品之前，请确保您已阅读知识共享 <a data-l10n-name="license-considerations">CC0 常见问题解答</a>。请注意，将您的作品贡献到公有领域是不可逆转的，即使您后来选择不同的条款或停止发布该作品。
debug-output-logging-restart-in-troubleshooting-mode-checkbox = { general-restartInTroubleshootingMode }
restart-in-troubleshooting-mode-menuitem =
    .label = 以故障排除模式重启...
    .accesskey = T
restart-in-troubleshooting-mode-dialog-title = { general-restartInTroubleshootingMode }
restart-in-troubleshooting-mode-dialog-description = { -app-name } 将重新启动并禁用所有插件。启用故障排除模式时，某些功能可能无法正常工作。
menu-ui-density =
    .label = 紧凑度
menu-ui-density-comfortable =
    .label = 舒适
menu-ui-density-compact =
    .label = 紧凑
pane-item-details = 条目详情
pane-info = 信息
pane-abstract = 摘要
pane-ai-insights = AI 洞察
pane-ai-rail = AI
pane-attachments = 附件
pane-notes = 笔记
pane-note-info = 笔记信息
pane-libraries-collections = 文库和分类
pane-tags = 标签
pane-related = 相关
pane-attachment-info = 附件信息
pane-attachment-preview = 预览
pane-attachment-annotations = 注释
pane-header-attachment-associated =
    .label = 重命名相关文件
item-details-pane =
    .aria-label = { pane-item-details }
section-info =
    .label = { pane-info }
section-abstract =
    .label = { pane-abstract }
section-ai-insights =
    .label = { $count ->
                 [0] { pane-ai-insights }
                *[other] { $count } 条洞察
             }
ai-insights-generating = 正在生成{ $title }…
ai-insights-cancel = 取消
# Plain text — html:button
ai-insights-follow-up = 追问
ai-insights-configure =
    .label = 设置 AI…
ai-insights-manage =
    .label = 管理转换…
section-attachments =
    .label =
        { $count ->
           *[other] { $count } 个附件
        }
section-attachment-preview =
    .label = { pane-attachment-preview }
section-attachments-annotations =
    .label =
        { $count ->
           *[other] { $count } 个注释
        }
section-attachments-move-to-trash-message = 您确定要将 “{ $title }” 移动到回收站吗？
section-notes =
    .label =
        { $count ->
           *[other] { $count } 个笔记
        }
section-libraries-collections =
    .label = { pane-libraries-collections }
section-tags =
    .label =
        { $count ->
           *[other] { $count } 个标签
        }
section-related =
    .label = { $count } 个相关
section-attachment-info =
    .label = { pane-attachment-info }
section-button-remove =
    .tooltiptext = { general-remove }
section-button-add =
    .tooltiptext = { general-add }
section-button-open =
    .tooltiptext = 在标签页中打开
section-button-expand =
    .dynamic-tooltiptext = 展开此栏
    .label = 展开 { $section } 栏
section-button-collapse =
    .dynamic-tooltiptext = 折叠此栏
    .label = 折叠 { $section } 栏
annotations-count =
    { $count ->
       *[other] { $count } 个注释
    }
section-button-annotations =
    .title = { annotations-count }
    .aria-label = { annotations-count }
attachment-preview =
    .aria-label = { pane-attachment-preview }
sidenav-info =
    .tooltiptext = { pane-info }
sidenav-abstract =
    .tooltiptext = { pane-abstract }
sidenav-ai-insights =
    .tooltiptext = { pane-ai-insights }
sidenav-ai-chat =
    .tooltiptext = { pane-ai-chat }
sidenav-attachments =
    .tooltiptext = { pane-attachments }
sidenav-notes =
    .tooltiptext = { pane-notes }
sidenav-note-info =
    .tooltiptext = { pane-note-info }
sidenav-attachment-info =
    .tooltiptext = { pane-attachment-info }
sidenav-attachment-preview =
    .tooltiptext = { pane-attachment-preview }
sidenav-attachment-annotations =
    .tooltiptext = { pane-attachment-annotations }
sidenav-libraries-collections =
    .tooltiptext = { pane-libraries-collections }
sidenav-tags =
    .tooltiptext = { pane-tags }
sidenav-related =
    .tooltiptext = { pane-related }
sidenav-main-btn-grouping =
    .aria-label = { pane-item-details }
sidenav-reorder-up =
    .label = 上移此栏
sidenav-reorder-down =
    .label = 下移此栏
sidenav-reorder-reset =
    .label = 恢复栏顺序
toggle-item-pane =
    .tooltiptext = 开/合条目窗格
toggle-ai-rail =
    .tooltiptext = 开/合 AI 窗格
toggle-context-pane =
    .tooltiptext = 开/合内容窗格
pin-section =
    .label = 固定此栏
unpin-section =
    .label = 取消固定此栏
collapse-other-sections =
    .label = 折叠其他栏
expand-all-sections =
    .label = 展开所有栏
abstract-field =
    .placeholder = 添加摘要...
tag-field =
    .aria-label = { general-tag }
tagselector-search =
    .placeholder = 筛选标签
context-notes-search =
    .placeholder = 搜索笔记
context-notes-return-button =
    .aria-label = { general-go-back }
new-collection = 新建分类…
menu-new-collection =
    .label = { new-collection }
toolbar-new-collection =
    .tooltiptext = { new-collection }
new-collection-dialog =
    .title = 新建分类
    .buttonlabelaccept = 创建分类
new-collection-name = 名称:
new-collection-create-in = 创建到：
show-publications-menuitem =
    .label = 显示我的出版物
attachment-info-title = 标题
attachment-info-filename = 文件名
attachment-info-accessed = 访问时间
attachment-info-pages = 页数
attachment-info-modified = 修改日期
attachment-info-index = 已索引
attachment-info-convert-note =
    .label =
        迁移到{ $type ->
            [standalone] 独立
            [child] 条目
           *[unknow] 新
        }笔记
    .tooltiptext = 已不再支持向附件添加笔记，但您可以将其迁移到单独的笔记后进行编辑。
section-note-info =
    .label = { pane-note-info }
note-info-title = 标题
note-info-parent-item = 上级条目
note-info-parent-item-button =
    { $hasParentItem ->
        [true] { $parentItemTitle }
       *[false] 无
    }
    .title =
        { $hasParentItem ->
            [true] 在文献库中查看上级条目
           *[false] 在文献库中查看笔记
        }
note-info-date-created = 创建
note-info-date-modified = 修改日期
note-info-size = 大小
note-info-word-count = 字数
note-info-character-count = 字符数
item-title-empty-note = 未命名笔记
attachment-preview-placeholder = 无可预览的附件
attachment-rename-from-parent =
    .tooltiptext = 重命名文件以匹配上级条目
account-log-in = 登录
account-not-logged-in-text = 登录AhaFrog-Research账户以同步你的数据。
account-error-login-session-expired = 登录会话已过期。请重试。
toggle-preview =
    .label =
        { $type ->
            [open] 隐藏
            [collapsed] 显示
           *[unknown] 切换
        }附件预览
annotation-image-not-available = [图像不可用]
quicksearch-mode =
    .aria-label = 快速搜索模式
quicksearch-input =
    .aria-label = 快速搜索
    .placeholder = { $placeholder }
    .aria-description = { $placeholder }
advanced-search = 高级搜索
menuitem-advanced-search =
    .label = { advanced-search }
quicksearch-advanced-search-button =
    .tooltiptext = { advanced-search }
    .aria-label = { advanced-search }
advanced-search-close =
    .tooltiptext = 关闭高级搜索
advanced-search-expand =
    .tooltiptext = 展开高级搜索
advanced-search-collapse =
    .tooltiptext = 折叠高级搜索
item-pane-header-view-as =
    .label = 显示为
item-pane-header-none =
    .label = 无
item-pane-header-title =
    .label = 标题
item-pane-header-titleCreatorYear =
    .label = 标题、创建者、年份
item-pane-header-bibEntry =
    .label = 参考文献表条目
item-pane-header-more-options =
    .label = 更多选项
item-pane-message-items-selected =
    { $count ->
        [0] 未选择条目
        [one] 已选择 { $count } 个条目
       *[other] 已选择 { $count } 个条目
    }
item-pane-message-collections-selected =
    { $count ->
       *[other] 已选择 { $count } 个分类
    }
item-pane-message-searches-selected =
    { $count ->
       *[other] 已选择 { $count } 个搜索结果
    }
item-pane-message-objects-selected =
    { $count ->
       *[other] 已选择 { $count } 个对象
    }
item-pane-message-unselected =
    { $count ->
        [0] 此视图中没有条目
        [one] 此视图中有 { $count } 个条目
       *[other] 此视图中有 { $count } 个条目
    }
item-pane-message-objects-unselected =
    { $count ->
        [0] 此视图中没有对象
        [one] 此视图中包含 { $count } 个对象
       *[other] 此视图中包含 { $count } 个对象
    }
item-pane-duplicates-merge-items =
    .label =
        { $count ->
           *[other] 合并 { $count } 个条目
        }
locate-library-lookup-no-resolver = 您必须从 { -app-name } 设置的 { $pane } 窗格中选择解析器。
architecture-win32-warning-message = 切换到 64 位版本的 { -app-name } 以获得最佳性能。不会影响您的数据。
architecture-warning-action = 下载 64 位版本的 { -app-name }
architecture-x64-on-arm64-message = { -app-name } 目前以模拟模式运行。请使用原生版本的 { -app-name } 以获得最佳性能。
architecture-x64-on-arm64-action = 下载适配 ARM64 的 { -app-name }
first-run-guidance-authorMenu = { -app-name } 也允许您指定“编辑”和“译者”。您可以从此菜单中选择，将“作者”更改为“编辑”或“译者”。
first-run-guidance-readAloud = { -app-name }  现在可以使用自然流畅的语音为你朗读文档。
advanced-search-remove-btn =
    .tooltiptext = 移除条件
advanced-search-add-btn =
    .tooltiptext = 添加条件
advanced-search-group-btn =
    .tooltiptext = 添加条件组
advanced-search-remove-group-btn =
    .tooltiptext = 删除组
advanced-search-ungroup-btn =
    .tooltiptext = 取消条件组合
advanced-search-result-level-menu =
    .aria-label = 结果类型
advanced-search-result-level-prefix-root =
    .value = 查找
advanced-search-join-prefix-root =
    .value = 匹配
advanced-search-result-level-any =
    .label = 任意条目
advanced-search-result-level-item =
    .label = 顶级条目
advanced-search-result-level-attachment =
    .label = 附件
advanced-search-result-level-note =
    .label = 笔记
advanced-search-result-level-annotation =
    .label = 注释
advanced-search-binding-menu =
    .aria-label = 与同一条目匹配
advanced-search-binding-separate =
    .label = separately
advanced-search-binding-same-attachment =
    .label = 在同一附件中
advanced-search-binding-same-note =
    .label = 在同一笔记中
advanced-search-binding-same-annotation =
    .label = 在同一注释中
advanced-search-of-the-following =
    .value = 以下
advanced-search-binding-hint-attachment =
    .value = 这些条件可以匹配不同的附件。
advanced-search-binding-hint-note =
    .value = 这些条件可以匹配不同的笔记。
advanced-search-binding-hint-annotation =
    .value = 这些条件可以匹配不同的注释。
advanced-search-level-warning-mixed = These conditions cannot all match the same item, so this search will never return results. Try matching “{ $matchAny }” of them, or set the result type to “{ $topLevelItems }”.
advanced-search-level-warning-unreachable = This search has a condition that cannot apply to the chosen result type. Set the result type to “{ $topLevelItems }” or remove the incompatible condition.
advanced-search-group-warning-unreachable =
    A condition here cannot be in the same { $entity ->
        [attachment] attachment
        [note] note
       *[annotation] annotation
    }. Match these separately or remove the incompatible condition.
advanced-search-group-warning-mixed = These conditions cannot all match the same item, so this group will never match. Try matching “{ $matchAny }” of them, or set the result type to “{ $topLevelItems }”.
advanced-search-bind-same-attachment =
    .label = 匹配相同的附件
advanced-search-bind-same-note =
    .label = 匹配相同的笔记
advanced-search-bind-same-annotation =
    .label = 匹配相同的注释
advanced-search-conditions-menu =
    .aria-label = 搜索条件
    .label = { $label }
advanced-search-operators-menu =
    .aria-label = 操作符
    .label = { $label }
advanced-search-condition-input =
    .aria-label = 值
    .label = { $label }
search-operator-isEmpty = is empty
search-operator-isNotEmpty = is not empty
search-conditions-tooltip-fields = 字段：
search-conditions-collection = 分类
search-conditions-savedSearch = 保存的搜索
search-conditions-itemTypeID = 条目类型
search-conditions-tag = 标签
search-conditions-numTags = # of Tags
search-conditions-numNotes = # of Notes
search-conditions-numAttachments = # of Attachments
search-conditions-numAnnotations = # of Annotations
search-conditions-note = 笔记
search-conditions-childNote = 子笔记
search-conditions-creator = 创建者
search-conditions-thesisType = 论文类型
search-conditions-reportType = 报告类型
search-conditions-videoRecordingFormat = 视频格式
search-conditions-audioFileType = 音频文件类型
search-conditions-audioRecordingFormat = 音频格式
search-conditions-letterType = 信件类型
search-conditions-interviewMedium = 采访媒体
search-conditions-manuscriptType = 手稿类型
search-conditions-presentationType = 演稿类型
search-conditions-mapType = 地图类型
search-conditions-artworkMedium = 艺术品媒介
search-conditions-dateModified = 修改日期
search-conditions-fulltextContent = 附件内容
search-conditions-programmingLanguage = 编程语言
search-conditions-fileTypeID = 附件类型
search-conditions-attachmentStorageType = Attachment Storage Type
search-conditions-lastRead = 附件最后阅读时间
search-conditions-annotationText = 文本注释
search-conditions-annotationComment = 注释评论
search-conditions-annotationType = 注释类型
search-conditions-annotationColor = 注释颜色
search-conditions-annotationAuthor = 注释作者
search-conditions-anyField = 任何字段
search-conditions-titleCreatorYear = 标题、创建者、年份
search-conditions-submenu-attachment = 附件
search-conditions-submenu-annotation = 注释
search-conditions-short-fulltextContent = 内容
search-conditions-short-fileTypeID = 音频文件类型
search-conditions-short-attachmentStorageType = Storage Type
search-conditions-short-lastRead = 最后阅读时间
search-conditions-short-annotationText = 文本
search-conditions-short-annotationComment = 评论
search-conditions-short-annotationType = 类型
search-conditions-short-annotationColor = 颜色
search-conditions-short-annotationAuthor = 作者
find-pdf-files-added =
    { $count ->
       *[other] 已添加 { $count } 个文件
    }
select-items-window =
    .title = 选择条目
select-items-dialog =
    .buttonlabelaccept = 选择
select-items-convertToStandalone =
    .label = 转为独立
select-items-convertToStandaloneAttachment =
    .label =
        { $count ->
           *[other] 转为独立附件
        }
select-items-convertToStandaloneNote =
    .label =
        { $count ->
           *[other] 转为独立笔记
        }
file-type-webpage = 网页
file-type-image = 图片
file-type-pdf = PDF
file-type-audio = 音频
file-type-video = 视频
file-type-presentation = 演示文档
file-type-document = 文档
file-type-ebook = 电子书
attachment-storage-type-storedFile = Stored File
attachment-storage-type-linkedFile = Linked File
attachment-storage-type-webLink = Web Link
post-upgrade-message = 你已升级到 <span data-l10n-name="post-upgrade-appver">{ -app-name } { $version } </span>！了解一下<a data-l10n-name="new-features-link">新特性</a>。
post-upgrade-remind-me-later =
    .label = { general-remind-me-later }
post-upgrade-done =
    .label = { general-done }
text-action-paste-and-search =
    .label = 粘贴并搜索
mac-word-plugin-install-message = { -app-name } 需要访问 Word 数据才能安装 Word 插件。
mac-word-plugin-install-folder-message = { -app-name }  需要访问 Word 的 startup 文件夹才能安装 Word 插件。
mac-word-plugin-install-action-button =
    .label = 安装 Word 插件
mac-word-plugin-install-remind-later-button =
    .label = { general-remind-me-later }
mac-word-plugin-install-dont-ask-again-button =
    .label = { general-dont-ask-again }
mac-word-plugin-install-folder-dialog-title = 将插件安装到 Word 的 startup 文件夹中
mac-word-plugin-install-folder-dialog-button = 安装
mac-word-plugin-install-wrong-folder-selected = 必须选择建议的文件夹。请重试且不要选择其他文件夹。
file-renaming-banner-message = { -app-name } 现在支持在您修改条目时自动保持附件文件名同步。
file-renaming-banner-documentation-link = { general-learn-more }
file-renaming-banner-settings-link = { general-settings }
connector-version-warning = { -app-name } Connector 必须更新才能与该版本的 { -app-name } 兼容。
userjs-pref-warning = 某些 { -app-name } 设置已通过不支持的方法被覆盖。{ -app-name } 将恢复这些设置并重新启动。
migrate-extra-fields-progress-message = 从其他字段迁移至新字段
search-normalization-progress-message = Indexing items for search
long-tag-fixer-window-title =
    .title = 拆分标签
long-tag-fixer-button-dont-split =
    .label = 不要拆分
menu-normalize-attachment-titles =
    .label = 规范附件标题…
normalize-attachment-titles-title = 规范附件标题
normalize-attachment-titles-text =
    { -app-name } 使用上级条目元数据自动重命名磁盘上的文件，但它对主要附件使用单独的、更简单的标题，如“Full Text PDF”、“Preprint PDF”或“PDF”，以保持条目列表的整洁，避免重复信息。
    
    在旧版本的 { -app-name } 中以及使用某些插件时，附件标题可能会被不必要地修改以匹配文件名。
    
    是否要更新所选附件以使用更简单的标题？只有标题与文件名匹配的主要附件才会被更改。
banner-close-button =
    .aria-label = 关闭通知
plugins-blocked-plugin =
    .message = 此插件已被 { -app-name } 禁用。
data-dir-unsupported-storage = 如果 { -app-name } 的数据目录位于云存储文件夹（如OneDrive、Dropbox等）或网络共享位置，则可能会出现这种情况。
login-manager-reset = { -app-name } 无法读取您保存的登录信息，因此已重置。请在 { -app-name } 设置的 { preferences-pane-account } 窗格中重新登录。
os-keystore-save-failed =
    { PLATFORM() ->
        [macos] { -app-name } couldn’t access the { -os-name } Keychain to securely save your credentials. Make sure your Keychain is accessible and try again.
        [windows] { -app-name } couldn’t securely save your credentials. Try again or restart { -app-name }.
       *[other] { -app-name } couldn’t access your { -os-name } keyring to securely save your credentials. Make sure a keyring service is running and try again.
    }
os-keystore-migrate-failed =
    { PLATFORM() ->
        [macos] { -app-name } couldn’t access the { -os-name } Keychain to encrypt your stored credentials. Your credentials remain stored unencrypted on disk. Make sure your Keychain is accessible and restart { -app-name }.
        [windows] { -app-name } couldn’t encrypt your stored credentials. Your credentials remain stored unencrypted on disk. Restart { -app-name } and try again.
       *[other] { -app-name } couldn’t access your { -os-name } keyring to encrypt your stored credentials. Your credentials remain stored unencrypted on disk. Make sure a keyring service is running and restart { -app-name }.
    }
search-button =
    .label = 搜索
save-search-new-button =
    .label = 保存搜索…
save-search-edit-button =
    .label = 保存
save-search-name-title = 保存搜索结果
save-search-name-message = 为已保存搜索输入一个名称:
saved-search-close-confirmation-title = 编辑已保存搜索
saved-search-close-confirmation-body = 是否要保存对此已保存搜索所做的更改？
item-pane-batch-editing-prompt =
    .aria-label = 批量编辑
item-pane-batch-editing-enable =
    .label = 编辑多个条目…
item-pane-batch-editing-multiple-values-placeholder = 多个
item-pane-batch-editing-clear-values = 清除所有值
item-pane-batch-editing-header =
    { $count ->
       *[other] 编辑 { $count } 个条目
    }
item-pane-batch-editing-done =
    .label = { general-done }
undo-action-edit-metadata =
    { $count ->
       *[other] 编辑 { $count } 个条目的元数据
    }
undo-action-edit-field =
    { $count ->
       *[other] 编辑 { $count } 个条目的 “{ $field }”
    }
undo-action-normalize-attachment-titles = 规范附件标题
undo-action-trash =
    { $count ->
       *[other] 删除 { $count } 个条目
    }
undo-action-restore-items =
    { $count ->
       *[other] 恢复 { $count } 个条目
    }
undo-action-trash-collection =
    { $count ->
       *[other] 删除 { $count } 个分类
    }
undo-action-trash-search =
    { $count ->
       *[other] 删除 { $count } 个已保存搜索
    }
undo-action-restore-collection =
    { $count ->
       *[other] 恢复 { $count } 个分类
    }
undo-action-restore-objects =
    { $count ->
        [one] Restore Object
       *[other] Restore { $count } Objects
    }
undo-action-add-to-collection =
    { $count ->
       *[other] 将 { $count } 个条目添加到分类
    }
undo-action-remove-from-collection =
    { $count ->
       *[other] 从分类中移除 { $count } 个条目
    }
undo-action-move-to-collection =
    { $count ->
       *[other] 将 { $count } 个条目移动到分类
    }
undo-action-rename-collection = 重命名分类
undo-action-move-collection = 移动分类
undo-action-add-tag =
    { $count ->
       *[other] 为 { $count } 个条目添加标签
    }
undo-action-change-tag = 更改标签
undo-action-split-tag = 拆分标签
undo-action-remove-tag =
    { $count ->
       *[other] 从 { $count } 个条目删除标签
    }
undo-action-remove-tags-from-item =
    { $count ->
       *[other] 删除 { $count } 个标签
    }
undo-action-remove-all-tags = 删除所有标签
undo-action-edit-note = 编辑笔记
undo-action-add-creator = 添加创建者
undo-action-remove-creator = 移除创建者
undo-action-edit-creator = 编辑创建者
undo-action-reorder-creator = 重新排序创建者
undo-action-change-type = 更改条目类型
undo-action-change-parent-item =
    { $count ->
       *[other] 为 { $count } 个条目改变上级条目
    }
undo-action-convert-to-standalone =
    { $count ->
       *[other] 将 { $count } 个条目转换为独立条目
    }
undo-action-add-related = 添加关联
undo-action-remove-related = 移除关联
undo-action-merge-items =
    { $count ->
       *[other] 合并 { $count } 个条目
    }
menu-edit-undo-action = 撤销 { $action }
menu-edit-redo-action = 重做 { $action }

collections-menu-open-ai-notebook =
    .label = 打开 AI 笔记本
collections-menu-open-canvas =
    .label = 打开画布
collections-menu-open-studio =
    .label = 在Studio中打开…
collections-menu-open-coding =
    .label = 在代码工作区中打开…
collections-menu-reset-coding-binding =
    .label = 重置代码工作区文件夹绑定
coding-bridge-choose-folder = 选择代码工作区文件夹
coding-bridge-launch-failed = 无法启动代码工作区。请在首选项中设置代码工作区可执行文件路径。
ai-notebook-sources = 来源
ai-notebook-figures = 主图
ai-translate = 翻译
ai-translate-document = 翻译全文
ai-translate-in-place = 原位翻译
ai-translate-in-place-off = 显示原文
ai-translation-save-note = 存入笔记
ai-translation-saved-note = 已存入笔记
ai-translation-bilingual = 显示原文
ai-translation-starting = 正在准备翻译…
ai-translation-no-text = 这份文档没有文字层，可能是扫描件。请先做 OCR。
ai-translation-progress = 正在翻译… { $done }/{ $total }
ai-translation-segment-failed = 这一段没能翻译。
ai-translating = 正在翻译…
ai-translation-truncated = 选中内容较长,只翻译了前面一部分。
ai-reflow-converting = 正在分析文档结构…
ai-reflow-toolbar = 翻译与导出
ai-reflow-outline = 大纲
ai-reflow-mode-source = 原文
ai-reflow-mode-translation = 译文
ai-reflow-mode-bilingual = 逐段对照
ai-reflow-translate = 翻译全文
ai-reflow-translate-block = 翻译本段
ai-reflow-copy-markdown = 复制 Markdown
ai-reflow-copied = 已复制 Markdown
ai-reflow-rebuild = 重新转换
ai-reflow-page-title =
    .title = 回到 PDF 第 { $page } 页
ai-reflow-figure =
    .alt = 图 { $number }
ai-reflow-figure-on-page = 第 { $page } 页上的图
ai-main-figures-progress = 正在提取主图… { $done }/{ $total }
ai-notebook-figures-none = 这些文献中没有找到主图。
ai-notebook-figures-failed = 主图提取失败。
ai-notebook-synthesise = 生成综述
ai-notebook-synthesising = 正在通读该分类的全部文献…
ai-notebook-input =
    .placeholder = 就这些来源提问…
# Plain text (not .label) — these bind to html:button textContent.
ai-notebook-send = 发送
ai-notebook-cancel = 停止
ai-notebook-not-configured = 尚未配置 AI 接口。请到 设置 → AI 中设置。
ai-notebook-context-truncated = 这次回答只用到了该分类的一部分内容——它超出了 token 预算。可在 设置 → AI 中调高预算以纳入更多。
ai-main-figures-extracting = 正在提取主图…

menu-tools-ai-notebook =
    .label = AI 笔记本…
menu-tools-ai-notebook-title = AI 笔记本
menu-tools-ai-notebook-no-collection = 请先选中一个分类。笔记本的范围是某个分类及其子分类中的条目。

pane-ai-chat = 追问本文
section-ai-chat =
    .label = { pane-ai-chat }
pane-ai-studio = Studio
section-ai-studio =
    .label = { pane-ai-studio }
sidenav-ai-studio =
    .tooltiptext = { pane-ai-studio }
pane-ai-artifacts = 产物
section-ai-artifacts =
    .label = { pane-ai-artifacts }
sidenav-ai-artifacts =
    .tooltiptext = { pane-ai-artifacts }
ai-artifacts-empty = 尚无已登记产物。AI 笔记、Studio页面和画布会出现在这里。
ai-artifacts-add-to-chat = 加入 Chat
ai-artifacts-open-in-coding = 在代码工作区中打开
ai-artifacts-sync-from-coding = 从代码工作区同步
ai-artifacts-no-coding-binding = 请先为该条目所属分类绑定代码工作区。
ai-artifacts-send-edgeless = 发送到画布
ai-artifacts-send-page = 发送到画布（页面）
ai-artifacts-conflict-keep-zotero = 保留 { -app-name } 中的版本
ai-artifacts-conflict-keep-coding = 保留代码工作区
ai-artifacts-conflict-keep-both = 两者都保留
pane-ai-coding = 代码
section-ai-coding =
    .label = { pane-ai-coding }
sidenav-ai-coding =
    .tooltiptext = { pane-ai-coding }
ai-coding-project-label = 项目
ai-coding-binding-label = 工作区
# Plain text (not .label) — these bind to html:button textContent.
ai-coding-open-external = 在外部打开…
ai-coding-rebind = 更换文件夹…
ai-coding-reset = 重置绑定
ai-coding-no-collection = 请选择一个分类
ai-coding-unbound = 未绑定
ai-coding-pick-placeholder = 选择分类…
ai-coding-opened = 已打开代码工作区标签页
# Plain text (not .label) — these bind to html:button textContent.
coding-context-collapse = 隐藏上下文
coding-context-expand = 显示上下文
coding-context-strip-open = 上下文
coding-agent-open-in = 在 { $name } 中打开
coding-context-ai-managed = AI:{ $model } · 由 { -app-name } 管理
coding-context-ai-unconfigured = AI 未配置，请在 { -app-name } 设置中配置
coding-context-project = 项目
coding-context-literature = 文献
coding-context-runs = 运行记录
coding-context-actions = 操作
coding-context-server-running = 服务器运行于端口 { $port }
coding-context-server-error = 服务器启动失败
coding-context-retry = 重试服务器
coding-context-rebind = 重新绑定文件夹…
coding-context-export-run = 导出 Run 到 { -app-name }
coding-context-open-external = 在外部代码工作区中打开
coding-context-reset-binding = 重置文件夹绑定
coding-context-no-runs = 暂无 agent 运行记录
coding-context-export-disabled = 请选择已完成的 run 再导出
ai-studio-generate =
    .label = 在Studio中生成…
# Plain text — html:button in the artifact list.
ai-studio-open = 打开
ai-studio-not-configured = 尚未配置 AI 接口。请到 设置 → AI 中设置。
ai-studio-generating = 正在启动Studio…
ai-studio-ready = 已在Studio中打开
ai-studio-stage-skill = 正在加载技能…
ai-studio-stage-context = 正在读取条目…
ai-studio-stage-generate = 正在生成…
ai-studio-stage-generate-stream = 正在生成…（已收到 { $chars } 字符）
ai-studio-stage-save = 正在保存…
ai-studio-stage-open = 正在打开…
menu-tools-ai-studio =
    .label = 打开Studio…
menu-tools-ai-studio-title = Studio
menu-tools-ai-studio-no-item = 请先选中一个普通文献条目。Studio会以标签页形式打开。
studio-workspace-tab-title = studio · { $title }
studio-workspace-title = studio
studio-workspace-ds-none = 无 — 自由发挥
studio-workspace-ds-hint = 只有选了设计系统才会注入它的 token。
studio-workspace-advanced = 更多选项
studio-workspace-privacy = 会保存为这条目下的附件，只有你看得到。
studio-workspace-cannot-edit = 当前条目所在文库不可编辑，无法在Studio中保存。
studio-workspace-generate = 创建
studio-workspace-back = 返回Studio
studio-workspace-artifacts = 设计
studio-workspace-artifacts-empty = 还没有设计——选择类型和技能，然后创建。
studio-workspace-open-artifact = 打开
studio-workspace-output-label = 输出类型
studio-workspace-stage-hint = 生成的成果会作为附件留在这条目下

studio-workspace-canvas-title = studio
studio-workspace-new-sketch = 新建草图
studio-workspace-new-browser = 新建浏览器
studio-workspace-create-document = 新建文档
studio-workspace-upload = 上传
studio-workspace-canvas-empty = 作品会出现在这里
studio-workspace-drop-title = 把文件拖到这里
studio-workspace-drop-body = 图片、文档、文献或文件夹 —— 智能体会把它们当作上下文。

# The composer: the rail is a place to say what you want, not a form to fill.
studio-workspace-brief =
    .placeholder = 用这个项目的论文做一份 12 页左右的组会汇报…
studio-workspace-send = 发送
studio-workspace-more = +
studio-workspace-cancelled = 已取消
studio-mode-tab-prototype = 原型
studio-mode-tab-deck = 演示文稿
studio-mode-tab-design = 设计
studio-mode-tab-image = 图像
studio-mode-tab-other = 其他

pane-canvas = 画布
section-canvas =
    .label = { pane-canvas }
sidenav-canvas =
    .tooltiptext = { pane-canvas }

ai-chat-input =
    .placeholder = 就这篇文献提问…
# Plain text (not .label) — these bind to html:button textContent.
ai-chat-send = 发送
ai-chat-cancel = 停止
ai-chat-generating = 正在生成…
# How many things an answer looked up before writing itself.
ai-lookups-summary = 查了 { $count } 次

ai-tool-proposal-title = 运行论文工具：{ $tool }
ai-tool-proposal-run = 运行
ai-tool-proposal-decline = 暂不
ai-tool-proposal-running = 正在运行…
ai-tool-proposal-done = 已运行 · 记录 { $run }
ai-tool-proposal-failed = 工具运行失败：{ $error }
ai-tool-proposal-declined = 未运行

# Provenance: where an answer, note or item came from (elements/utils/aiProvenance.mjs)
ai-provenance-show = 来源
section-ai-provenance =
    .label = 来源
ai-provenance-origin = 从哪来
ai-provenance-uses = 用在哪
ai-provenance-loading = 正在读取来源…
ai-provenance-failed = 读取来源失败
ai-provenance-none = 没有来源记录（可能早于来源账本）
ai-provenance-count-human = 人 { $count }
ai-provenance-count-ai = AI { $count }
ai-provenance-count-source = 数据源 { $count }
ai-provenance-actor-human =
    { $name ->
        [local] 你
       *[other] { $name }
    }
ai-provenance-actor-ai = AI · { $name }
ai-provenance-actor-source = { $name }
ai-provenance-action-import = 导入
ai-provenance-action-ask = 提问
ai-provenance-action-answer = 回答
ai-provenance-action-lookup = 查询数据库
ai-provenance-action-edit = 编辑
ai-provenance-action-decide = 判定
ai-provenance-action-cites = 引用
ai-provenance-action-review = 复核
ai-provenance-action-screen = 筛选
ai-provenance-action-run = 运行
ai-provenance-action-create = 创建
ai-provenance-action-export = 导出
ai-provenance-ref-gone = { $name }（已删除）
ai-provenance-ref-step = 第 { $n } 步
ai-provenance-refs-more = 还有 { $count } 条

# Decision queue: a person judging AI proposals (elements/utils/aiDecisions.mjs)
ai-decisions-handled = AI 有把握的 { $count } 项（已折叠）
ai-decisions-accept-all = 全部接受（{ $count }）
ai-decision-accept = 接受 (A)
ai-decision-reject = 拒绝 (R)
ai-decision-modify = 修改 (E)
ai-decision-reason =
    .placeholder = 写下理由，回车确认
ai-decision-done-accept = 已接受
ai-decision-done-reject = 已拒绝
ai-decision-done-modify = 已修改
ai-chat-not-configured = 尚未配置 AI 接口。请到 设置 → AI 中设置。
ai-chat-context-chip = 上下文：{ $title }
ai-chat-context-chip-dismiss =
    .aria-label = 关闭上下文

ai-notebook-mode-chat = 通读
ai-notebook-mode-ask = 检索
ai-notebook-ask-planning = 正在规划检索策略…
ai-notebook-ask-searching = 正在从 { $searches } 个角度检索…
ai-notebook-ask-answering = 正在汇总答案…
ai-notebook-ask-figures = 正在准备主图…

# The folder-level surfaces on the items toolbar. Icon-only, like the rest of
# this toolbar: three text labels did not fit and truncated to single letters.
toolbar-collection-canvas =
    .tooltiptext = 本分类的画布
toolbar-collection-studio =
    .tooltiptext = 在Studio中设计本分类
toolbar-collection-coding =
    .tooltiptext = 在代码工作区中打开本分类

## AhaFrog home / project hub
home-kicker = AHAFROG
home-title = 你的研究，都在一处
home-lede = 一个项目就是一个文件夹：文献、笔记、画布、设计、代码和数据都放在里面，存在你选的位置。
home-projects = 项目
home-new-project = 新建项目
home-new-project-prompt = 给项目起个名字。工作区里会创建同名文件夹。
home-new-project-default = 新项目
home-no-projects = 还没有项目。新建一个，或者把已有的分类变成项目。
home-setup-kicker = 从这里开始
home-setup-title = 选一个存放研究的文件夹
home-setup-body = 所有项目都建在这个文件夹里。不选的话，默认放在“文稿/AhaFrog Projects”。
home-setup-choose = 选择文件夹…
home-capabilities = 可以做什么
home-capabilities-in = 在“{ $project }”里
home-cap-library = 文献
home-cap-library-body = 收集、检索、引用。文献是项目 papers/ 文件夹里的真实文件。
home-cap-notes = 写作和笔记
home-cap-notes-body = 块编辑器，可以插入引用，并跳回文献库。
home-cap-brainstorm = 头脑风暴
home-cap-brainstorm-body = 无限画布：把图表、摘录和想法并排摆开。
home-cap-design = Studio与演讲
home-cap-design-body = Studio：用本项目的文献做图、海报和幻灯片。
home-cap-reports = 报告
home-cap-reports-body = 读完整个项目的文献，写成带引用的报告。
home-cap-data = 数据分析与可视化
home-cap-data-body = 在项目的 code/ 文件夹里调用 Claude、Codex 等 agent。
home-need-project = 先在左边选一个项目——这些操作都是针对项目的。
home-canvas-failed = 没能为这个项目创建画布。
home-studio-unavailable = 没有安装Studio。
home-no-report-templates = 还没有能作用于整个分类的报告模板。可以在 设置 → AI 里添加。
home-report-running = 正在阅读这个项目里的 { $count } 篇文献并撰写报告，可能需要一两分钟…
home-adopt-papers = 把文献移到项目文件夹
home-adopt-confirm = 这会把“{ $project }”里的附件从 { -app-name } 的存储文件夹移到项目的 papers/ 文件夹。批注和引用都会保留。移动文件无法撤销。继续吗？
home-adopt-progress = 正在移动 { $done } / { $total }…
home-adopt-done = 已移动 { $moved }，跳过 { $skipped }，失败 { $failed }。
home-reveal-folder = 在访达中显示
home-new-subproject = 新建子项目
home-new-subproject-default = 新子项目
home-new-subproject-prompt = 给子项目起个名字。它会成为“{ $project }”的子分类，并在项目文件夹里有自己的文件夹。
home-pick-project = 在左边选一个项目
home-new-canvas-default = 未命名画布
home-paper-count = { $count } 篇文献
home-shelf-canvas = 画布 · { $count }
home-shelf-canvas-new = 新建画布
home-shelf-canvas-empty = 还没有画布。每张画布都是项目 canvas/ 文件夹里的一个文件。
home-shelf-studio = 设计稿 · { $count }
home-shelf-studio-new = 打开Studio
home-shelf-studio-empty = 还没有设计稿。Studio会读取这个项目的文献和笔记。
home-shelf-notes = 笔记 · { $count }
home-shelf-notes-new = 新建笔记
home-shelf-notes-empty = notes/ 里还没有笔记。
home-shelf-code = 代码 · { $count }
home-shelf-code-new = 在代码工作区中打开
home-shelf-code-empty = 代码工作区会在这个项目的 code/ 文件夹里打开。
home-shelf-data = 数据 · { $count }
home-shelf-data-empty = 把数据集放进 data/，Studio和代码工作区都能读到。
home-shelf-subprojects = 子项目 · { $count }
home-shelf-subprojects-new = 新建子项目
home-shelf-subprojects-empty = 没有子项目。这个项目下的子分类会自动成为子项目。
home-shelf-office = 文档 · { $count }
home-shelf-office-empty = Word 文档、表格和幻灯片都放在项目的 office/ 文件夹里。导入时原文件不会被改动。
home-shelf-office-doc = 新建文档
home-shelf-office-sheet = 新建表格
home-shelf-office-slides = 新建幻灯片
home-shelf-office-import = 导入 Word / Excel / PPT…
office-kind-doc = 文档
office-kind-sheet = 表格
office-kind-slides = 幻灯片
office-new-doc-default = 未命名文档
office-new-sheet-default = 未命名表格
office-new-slides-default = 未命名幻灯片
office-import-title = 导入 Office 文件
office-import-unsupported = 只能导入 .docx、.xlsx 和 .pptx 文件。
office-import-protected = “{ $name }”设置了密码，或是旧版 .doc / .xls / .ppt 格式。请先在 Office 里去掉密码，或另存为 .docx / .xlsx / .pptx，再导入。
office-import-invalid = “{ $name }”不是可读取的 .{ $format } 文件，可能已损坏或扩展名不对。
office-export = 导出为 .{ $format }
office-open-external = { $format ->
    [docx] 用 Word 打开
    [xlsx] 用 Excel 打开
   *[other] 用 PowerPoint 打开
}
office-changed-elsewhere = 文件已在别的软件里改过，点这里重新载入（这里之后的修改会丢弃）
home-shelf-draw = 绘图 · { $count }
home-shelf-draw-new = 新建绘图
home-shelf-draw-empty = 插图、海报和示意图存为项目 draw/ 文件夹里的 .svg，自带模版和图标素材。
draw-new-default = 未命名绘图
draw-export = 导出 .{ $format }
home-note-untitled = 未命名笔记
home-other-collections = 其他文献分类
home-make-project = 设为项目
home-view-work = 工作台
home-view-plan = 规划
planner-milestones = 里程碑
planner-add-milestone = 添加里程碑
planner-milestone-title = 里程碑名称
planner-milestone-date = 日期（YYYY-MM-DD）
planner-no-milestones = 还没有里程碑：加上投稿、组会、截止日期吧。
planner-col-todo = 待办
planner-col-doing = 进行中
planner-col-done = 已完成
planner-add-task =
    .placeholder = + 添加任务，回车确认
planner-designs = 设计稿 · { $count }
planner-open-studio = 在Studio中继续
planner-no-designs = 在Studio里为这个项目做的海报、插图和幻灯片会出现在这里。
project-panel-is-project = 项目 · 下面的操作作用于整个分类
project-panel-not-yet = 作用于整个分类；第一次使用会为它建立项目文件夹
project-panel-ask = 向整个项目提问
project-panel-plan = 项目规划
project-panel-note = 新建笔记
project-panel-canvas = 新建画布
project-panel-draw = 新建绘图
project-panel-doc = 新建文档
project-panel-studio = 新建设计
project-panel-coding = 代码
menu-tools-home =
    .label = 项目主页
toolbar-home =
    .tooltiptext = 项目主页（⇧⌘H）
home-tab-title = 项目主页
af-dialog-ok = 确定
af-dialog-cancel = 取消
af-frog-task-done = 又完成一项！
af-frog-all-done = 看板上的事都做完了，歇一会儿吧！
af-frog-milestone-done = 里程碑达成：{ $title }
af-frog-project-made = “{ $name }”开好了，开始吧！
af-frog-subproject-made = 子项目“{ $name }”开好了
coding-loading = 正在启动编程工作台…
canvas-loading = 正在打开画布…
af-frog-oops = 没成功，具体原因在上面。
af-frog-office-open-failed = 这个文件没能在这里打开，原文件没有被改动。
af-frog-office-save-failed = 刚才没能保存。修改还在编辑器里，稍后再试一次。
tab-rename-title = 重命名
tab-rename-failed = 没能重命名
tab-rename-exists = 这里已经有一个叫“{ $name }”的文件了。

## AI 对话：每篇文献 / 每个项目可有多个对话，以及推荐问题

ai-thread-new = + 新对话
ai-thread-untitled = 新对话
ai-thread-delete =
    .title = 删除对话
    .aria-label = 删除对话
ai-thread-delete-title = 删除这个对话？
ai-thread-delete-message = “{ $title }”会移到回收站，之后仍可恢复。
ai-thread-delete-accept = 删除
ai-thread-empty-title = 想问什么都可以
ai-thread-empty-hint-paper = 回答依据这篇文献的全文，并标注出处页码。
ai-thread-empty-hint-project = 回答依据这个项目里的全部文献，并标注出处。
ai-suggest-starters-label = 可以这样问
ai-suggest-followups-label = 接着问
ai-suggest-loading-starters = 正在为它想几个问题…
ai-suggest-loading-followups = 正在想接下来可以问什么…
ai-suggest-generic-contribution = 用一段话说说它的核心贡献是什么？
ai-suggest-generic-method = 它用了什么方法和数据？
ai-suggest-generic-limits = 主要的局限有哪些？
ai-suggest-generic-related = 和相关工作相比有什么不同？

## Documents: AI writing help and tracked review (office-ai-, review-)
office-ai-menu = AI
office-ai-rewrite = 改写所选（3 个版本）…
office-ai-paraphrase = 改述所选段落
office-ai-grammar = 语法与风格检查
office-ai-insert-citation = 插入引用…
office-ai-suggest-citations = 为所选论断推荐文献
office-ai-bibliography = 插入 / 更新参考文献
office-ai-rewrite-title = 怎么改？
office-ai-rewrite-placeholder = 例如：更学术一些、缩短成一句、论证更清楚…
office-ai-rewrite-go = 给我 3 个版本
office-ai-thinking = 小灵蛙在想…
office-ai-progress = 处理中… { $done } / { $total }
office-ai-choose = 选一个版本。接受之前，文档不会改动。
office-ai-use-version = 用这个
office-ai-cancel = 取消
office-ai-version-label = 版本 { $n }
office-ai-no-selection = 先选中一段文字
office-ai-not-configured = 还没有设置 AI 模型，请在 设置 → AI 里添加。
office-ai-failed = AI 没有返回可用的结果
office-ai-nothing-found = 没有需要修改的地方
review-panel-title = 修订
review-toggle = 修订 { $count }
review-track = 跟踪我的修改
review-accept = 接受
review-reject = 拒绝
review-accept-all = 全部接受
review-reject-all = 全部拒绝
review-empty = 没有待处理的修订
review-paragraph = 第 { $n } 段
review-paragraph-unknown = 其他位置
review-author-ai = AI
review-author-me = 我
review-kind-edit = 我的修改
review-author-compare = 另一版本
review-kind-compare = 文档比较
office-docs-compare-title = 与一个 Word 文档比较
office-docs-compare-same = 两个文档的文字相同
office-docs-dictionary-busy = 正在查“{ $word }”…
review-kind-rewrite = 改写
review-kind-paraphrase = 改述
review-kind-grammar = 语法
review-kind-citation = 引用
review-kind-cite-suggest = 推荐引用
review-history = 已处理（{ $count }）
review-status-accepted = 已接受
review-status-rejected = 已拒绝
review-conflict = 原文已经改动，无法直接应用
review-close = 关闭
office-cite-title = 插入引用
office-cite-search = 搜索本项目的文献…
office-cite-insert = 插入
office-cite-none = 本项目里没有匹配的文献
office-cite-suggest-title = 推荐文献
office-cite-add = 添加为待审引用
office-cite-done = 完成
office-cite-open = 查看原文
office-cite-source-missing = 这条引用的文献已不在文献库中。
office-cite-sentence-missing = 在原文中没有找到这条引用对应的句子。
office-cite-no-suggestions = 本项目里没有能明确支持这句话的文献
office-cite-bibliography-heading = 参考文献

## Reader: AI paraphrase of a selected passage (features/understand/readerParaphrase.js)
reader-af-paraphrase = 改写
reader-af-paraphrase-title = AI 改写
reader-af-paraphrase-original = 原文
reader-af-paraphrase-rewrite = 改写
reader-af-paraphrase-working = 正在改写…
reader-af-paraphrase-truncated = 选中的内容太长，只改写了前面一部分。
reader-af-paraphrase-review = 请对照原文核对改写。在你选择之前，不会插入到任何地方。
reader-af-paraphrase-copy = 连同引用复制
reader-af-paraphrase-copied = 已连同引用复制，可粘贴到 Word 或任意文档。
reader-af-paraphrase-insert = 插入文档
reader-af-paraphrase-pick-doc = 粘贴到「{ $project }」的哪个文档？
reader-af-paraphrase-new-doc = 新建文档
reader-af-paraphrase-doc-title = 改写摘录
reader-af-paraphrase-no-project = 这篇文献不在任何项目中，没有可打开的文档。改写已复制，粘贴到你正在写的地方即可。
reader-af-paraphrase-paste-hint = 已复制。在文档中按 { $shortcut } 粘贴改写和引用。
reader-af-paraphrase-note = 添加至笔记
reader-af-paraphrase-noted = 已添加到这篇文献的改写笔记。
reader-af-paraphrase-note-title = 改写摘录
reader-af-paraphrase-retry = 重新改写
reader-af-paraphrase-close = 关闭
reader-af-paraphrase-error = 改写失败：{ $message }
reader-af-practice = 练习
reader-af-find-papers = 找文献
reader-af-open-paper = 打开论文
reader-af-practice-paper = 练习整篇文献
reader-af-practice-paragraph = 练习这一段
reader-af-practice-title = 练习
reader-af-practice-close = 关闭
reader-af-practice-drag-hint = 拖动可移动 · 双击复位
reader-af-practice-scope-passage = 选中段落
reader-af-practice-scope-passage-page = 段落，第 { $page } 页
reader-af-practice-scope-paper = 整篇文献
reader-af-practice-working = 正在为这段文字出题…
reader-af-practice-working-paper = 正在阅读全文并出题…
reader-af-practice-truncated = 选中的文字较长，只使用前面的部分。
reader-af-practice-error = 无法生成练习：{ $message }
reader-af-practice-error-empty = 回复里没有可用的题目，请重试。
reader-af-practice-error-no-text = 无法读取这篇文献的文字。
reader-af-practice-retry = 重试
reader-af-practice-kind-mcq = 选择正确答案
reader-af-practice-kind-truefalse = 判断对错
reader-af-practice-kind-cloze = 填空
reader-af-practice-kind-order = 排序
reader-af-practice-kind-flashcard = 闪卡
reader-af-practice-again = 再试一次这道题
reader-af-practice-true = 正确
reader-af-practice-false = 错误
reader-af-practice-blank = 第 { $number } 空
reader-af-practice-order-hint = 按正确顺序点击下面的选项
reader-af-practice-flip = 显示答案
reader-af-practice-flip-hint = 点击卡片或按空格键翻面
reader-af-practice-knew = 记住了
reader-af-practice-learning = 还不熟
reader-af-practice-check = 检查
reader-af-practice-continue = 继续
reader-af-practice-right = 答对了！
reader-af-practice-wrong = 不太对
reader-af-practice-solution = 答案：{ $answer }
reader-af-practice-answer = 答案
reader-af-practice-done = 本轮完成
reader-af-practice-stat-accuracy = 首次正确率
reader-af-practice-stat-count = 题目数
reader-af-practice-save = 存入笔记
reader-af-practice-saved = 已存入这篇文献的笔记
reader-af-practice-paper-button = 练习整篇文献
reader-af-practice-more = 再来一轮
reader-af-practice-note-title = 练习
reader-af-practice-flashcards = 闪卡

## 找论文（features/library/ui/paperSearchDialog.js）
paper-search-action = 找论文
project-panel-find-papers = 找论文
paper-search-title = 找论文
paper-search-for = 为“{ $project }”
paper-search-close =
    .title = 关闭
paper-search-need-label = 你在找什么样的论文？
paper-search-need-placeholder =
    .placeholder = 用自己的话描述，比如：睡眠如何影响创造力，最好是近五年的实验研究
paper-search-auto = 帮我自动勾选最相关的 { $count } 篇（导入前仍需确认）
paper-search-next = 生成检索词
paper-search-queries-label = 要搜索的检索词（可以修改）
paper-search-add-query = + 添加检索词
paper-search-remove-query =
    .title = 删除这条检索词
paper-search-back = 返回修改
paper-search-run = 开始搜索
paper-search-thinking = 正在想该怎么搜…
paper-search-no-model = 还没有配置 AI 模型：直接用你的描述去搜索，结果不做相关性排序。
paper-search-searching = 正在 OpenAlex、Semantic Scholar 和 Crossref 中搜索…
paper-search-ranking = 正在挑出最相关的…
paper-search-results = 找到 { $count } 篇
paper-search-none = 没找到相关论文。换个说法描述，或者改改检索词试试？
paper-search-sources-failed = 这次有些来源没有响应：{ $sources }
paper-search-unranked = 未按相关性排序（没有 AI 模型），按搜索结果顺序显示。
paper-search-in-library = 已在库中
paper-search-open-access = 开放获取
paper-search-citations = 被引 { $count }
paper-search-abstract = 摘要
paper-search-no-abstract = 无摘要
paper-search-target = 导入到
paper-search-new-sub = 新建子项目…
paper-search-new-sub-title = 新建子项目
paper-search-new-sub-prompt = 在“{ $parent }”里新建一个子项目，名称：
paper-search-pdf = 自动下载开放获取 PDF
paper-search-import = { $count ->
    [0] 导入
   *[other] 导入 { $count } 篇
}
paper-search-importing = 正在导入 { $done }/{ $total }…
paper-search-imported = 已把 { $count } 篇放进“{ $target }”
paper-search-import-failed = 有 { $count } 篇没能导入。
paper-search-sources-rate-limited = 请求太频繁，这些来源暂时限流：{ $sources }。等一分钟再搜。
paper-search-import-partial = 已导入 { $count } 篇；仍勾选着的 { $failed } 篇没导入成功，再点导入可重试。
paper-search-retracted-hidden = 已隐藏 { $count } 篇撤稿论文。
paper-search-sources-bad-key = 这些来源拒绝了你填的 API key：{ $sources }。请到 设置 › AI › 找论文 检查。
paper-search-preprint = 预印本
    .title = 未经同行评审
paper-search-title-match = { $kind ->
    [near] 标题相近
   *[exact] 标题匹配
}
    .title = 标题就是你输入的那个，所以不受筛选影响，排在最前
paper-search-title-none = 没有找到标题为“{ $title }”的论文，下面是按关键词搜到的结果。
paper-search-filters-button = 筛选
paper-search-filters-none = 无筛选
paper-search-filters-scope = 这里的修改只对本次搜索生效。默认值在 设置 › AI › 找论文。
paper-search-filters-reset = 恢复我的默认
paper-search-filters-done = 完成
paper-search-filters-apply = 按新筛选重新搜索
paper-search-filter-general = 常规
paper-search-filter-years = 发表年份
paper-search-filter-years-any = 不限
paper-search-filter-years-last2 = 近 2 年
paper-search-filter-years-last5 = 近 5 年
paper-search-filter-years-last10 = 近 10 年
paper-search-filter-years-custom = 自定义范围
paper-search-filter-year-from =
    .placeholder = 最早
paper-search-filter-year-to =
    .placeholder = 最晚
paper-search-filter-year-dash = –
paper-search-filter-sort = 排序
paper-search-filter-sort-relevance = 按相关性
paper-search-filter-sort-date = 按日期（新的在前）
paper-search-filter-type = 类型
paper-search-filter-type-any = 不限类型
paper-search-filter-type-review = 综述
paper-search-filter-rank = 期刊分区（估算）
paper-search-filter-rank-any = 不限
paper-search-filter-rank-1 = Q1
paper-search-filter-rank-2 = Q1–Q2
paper-search-filter-rank-3 = Q1–Q3
paper-search-filter-rank-note = 按 OpenAlex 中期刊的两年平均被引估算，所有学科用同一把尺子，不是 JCR 或 SJR 分区。OpenAlex 不认识的期刊会保留并标注。
paper-search-filter-min-citations = 最少被引数
paper-search-filter-exclude-preprints = 排除预印本
paper-search-filter-open-access = 仅开放获取
paper-search-filter-citations = 包含引用（没有摘要、DOI 和 PDF 的条目）
paper-search-filter-patents = 包含专利
paper-search-filter-methods = 研究方法
paper-search-filter-methods-note = 由 AI 模型在排序时根据摘要判断，并标在每篇论文上。不做硬过滤：摘要常常没写。
paper-search-filter-design = 研究设计
paper-search-design-randomized-controlled-trial = 随机对照试验
paper-search-design-clinical-trial = 临床试验
paper-search-design-meta-analysis = 元分析
paper-search-design-systematic-review = 系统综述
paper-search-design-observational-study = 观察性研究
paper-search-design-case-report = 病例报告
paper-search-design-study-protocol = 研究方案
paper-search-filter-sample = 最小样本量
paper-search-filter-duration = 研究时长
paper-search-filter-duration-placeholder =
    .placeholder = 例如：至少 6 个月
paper-search-filter-sources = 来源
paper-search-filter-journals = 期刊
paper-search-filter-journals-placeholder =
    .placeholder = 多个用分号隔开
paper-search-filter-publishers = 出版社
paper-search-filter-fields = 学科领域
paper-search-filter-fields-placeholder =
    .placeholder = 英文名称，例如 Psychology, Neuroscience
paper-search-filter-countries = 国家
paper-search-filter-countries-placeholder =
    .placeholder = 两位国家代码，例如 CN, US
paper-search-chip-since = { $year } 年以来
paper-search-chip-until = { $year } 年以前
paper-search-chip-range = { $from }–{ $to } 年
paper-search-chip-sort = 新的在前
paper-search-chip-type = 仅综述
paper-search-chip-rank = { $rank ->
    [1] Q1
   *[other] Q1–Q{ $rank }
}（估算）
paper-search-chip-citations = 被引 ≥ { $count }
paper-search-chip-excludePreprints = 不要预印本
paper-search-chip-openAccessOnly = 开放获取
paper-search-chip-includePatents = 含专利
paper-search-chip-includeCitations = 不要纯引用条目
paper-search-chip-methods = 研究方法（AI 判断）
paper-search-chip-list = { $names }
paper-search-chip-remove =
    .title = 去掉（只对本次搜索）
paper-search-filtered-out = 有 { $count } 条结果不符合筛选，已略去。
paper-search-unchecked = 有 { $count } 条结果来自不能核对全部筛选条件的数据源，没核对的条件已标在每条上。
paper-search-rank-estimated = 期刊分区是估算值（OpenAlex 两年平均被引），不是官方分区。
paper-search-methods-ai = 研究方法由 AI 模型根据摘要判断，见每篇论文上的标注。
paper-search-methods-no-model = 研究方法筛选需要 AI 模型，这次没有生效。
paper-search-patents-unsupported = 这几个数据源都不收录专利，“包含专利”不起作用。
paper-search-unresolved = OpenAlex 里没找到，只按名称匹配：{ $names }
paper-search-unchecked-badge = 未核对：{ $what }
paper-search-quartile-badge = Q{ $quartile }（估）
    .title = 按 OpenAlex 中期刊的两年平均被引估算
paper-search-method-yes = 方法符合（AI）
paper-search-method-no = 方法不符（AI）
paper-search-method-unclear = 方法不明（AI）
paper-search-cited-by = 被引 { $count }
paper-search-related = 相关文章
paper-search-versions = { $count ->
    [0] 所有版本
   *[other] 全部 { $count } 个版本
}
paper-search-back-to-results = ← 返回搜索结果
paper-search-drill-citedBy = 引用了“{ $title }”的论文：共 { $total } 篇，显示 { $shown } 篇
paper-search-drill-related = 与“{ $title }”相关
paper-search-drill-versions = “{ $title }”的所有版本
paper-search-drill-loading = 正在问 OpenAlex…
paper-search-drill-not-found = OpenAlex 里没有这篇论文，没有可显示的内容。
paper-search-drill-none = 这里没有符合筛选的论文。
paper-search-version-label = { $version ->
    [publishedVersion] 正式发表版
    [acceptedVersion] 录用稿
    [submittedVersion] 预印本
   *[other] 其他记录
}
tab-menu-rename =
    .label = 重命名…
tab-menu-pin =
    .label = 固定标签页
tab-menu-unpin =
    .label = 取消固定
tab-menu-reveal =
    .label = 在访达中显示
tab-menu-close-left =
    .label = 关闭左侧标签页
tab-menu-close-right =
    .label = 关闭右侧标签页

## LaTeX 论文（xpcom/latex/latex.js + features/produce/latex 宿主）

home-shelf-latex = 论文 · { $count }
home-shelf-latex-new = 新建论文
home-shelf-latex-empty = LaTeX 论文放在项目的 latex/ 文件夹里，一篇一个文件夹，用本机的 TeX 编译。可以从出版社模版开始。
project-panel-latex = 新建论文
latex-compile = 编译
latex-compiling = 正在编译…
latex-auto = 自动
latex-auto-fix = 自动修复
latex-auto-fix-title = 编译失败时直接让模型给出修法。在你接受之前不会改动任何内容。
latex-engine = TeX 引擎
latex-files = 文件
latex-new-file = 新建文件
latex-new-file-placeholder = 文件名.tex，回车创建
latex-add-figure = 添加图片
latex-add-style = 添加你下载的 style 文件
latex-upload = 上传文件或 zip
latex-uploaded = 已加入文件数：
latex-upload-renamed = 同名保留两份，新的叫：
latex-upload-skipped = 未导入：
latex-upload-nothing = 这些文件论文里已经有了
latex-gallery-upload = 上传 zip 或文件…
latex-upload-pick = 选择 zip 或文件
latex-upload-filter = LaTeX 项目文件
latex-upload-no-tex = 最外层没有带 \documentclass 的 .tex 文件，没有可编译的内容。
latex-upload-too-big = 内容太多，无法导入（超过 5000 个文件或 500 MB）。
latex-style-none-in-zip = { $name } 里没有 style、文档类或参考文献样式文件
latex-style-pick = 选择你下载好的 style 文件
latex-style-filter = LaTeX style 文件
latex-style-added = style 文件已加入，导言区也指向它了
latex-style-copied = style 文件已拷进论文文件夹
latex-style-wrong-kind = { $name } 不是 style、文档类或参考文献样式文件
latex-style-fetch-failed = 没能从 { $venue } 取到 style 文件。自己下载一份，再用「用我自己的 style 文件」。
latex-preview = 预览
latex-issues = 问题
latex-ai = AI 建议
latex-no-issues = 没有错误或警告。
latex-no-pdf = 编译后在这里预览 PDF。
latex-cite = 插入引用
latex-refresh-refs = 参考文献
latex-refs-updated = 已从项目更新参考文献
latex-cite-search = 搜索作者、标题、年份或引用键
latex-cite-empty = 还没有参考文献：先把文献加入项目，再点“参考文献”刷新。
latex-ai-menu = AI
latex-ai-improve = 润色
latex-ai-paraphrase = 改写
latex-ai-shorten = 精简
latex-ai-translate-en = 译为英文
latex-ai-translate-zh = 译为中文
latex-ai-instruct = 按你的指令写 3 个版本
latex-ai-caption = 写图题
latex-ai-fix = 用 AI 修复
latex-ai-instruction-placeholder = 例如：更正式一些，加一句过渡…
latex-ai-go = 写 3 个版本
latex-ai-need-selection = 先选中一段文字，或把光标放在段落里。
latex-ai-need-figure = 把光标放在 figure 环境里。
latex-ai-thinking = 正在生成建议…
latex-ai-accept = 接受
latex-ai-reject = 拒绝
latex-ai-accept-all = 全部接受
latex-ai-reject-all = 全部拒绝
latex-ai-choose = 审阅这个版本
latex-ai-stale = 建议生成后原文已被改动，不能再应用。
latex-ai-empty = AI 的修改会作为建议出现在这里；只有你接受的修改才会写进文件。
latex-ai-undo-hint = 在编辑器里按 ⌘Z 可撤销已接受的修改。
latex-ai-no-change = AI 没有提出修改。
latex-ai-version = 版本
latex-ai-dismiss = 关闭
latex-ai-error = AI 请求失败
latex-ai-original = 原文
latex-no-tex = 没有找到 TeX。请安装 MacTeX（tug.org/mactex）或 TeX Live，然后重新打开这个标签页。
latex-compile-ok = 编译成功
latex-compile-failed = 编译失败
latex-compile-timeout = 编译时间过长，已停止
latex-first-compile-toast = 论文编译成功！
latex-errors = 错误
latex-warnings = 警告
latex-typesetting = 排版
latex-saved = 已保存
latex-saving = 正在保存…
latex-full-log = 完整日志
latex-zoom-in = 放大
latex-zoom-out = 缩小
latex-fit-width = 适合宽度
latex-synctex-hint = 双击 PDF 跳到对应源码
latex-gallery-title = 新建论文
latex-gallery-sub = 从出版社模版开始。LaTeX 论文放在项目的 latex/ 文件夹；Word 论文在“文档”里打开。
latex-gallery-name = 论文名称
latex-gallery-latex = LaTeX 模版
latex-gallery-word = Word 模版
latex-gallery-word-note = 按各出版社格式自制的起步模版。投稿前请对照出版社的官方模版（每张卡片上有链接）。
latex-gallery-create = 创建 LaTeX 论文
latex-gallery-create-word = 创建 Word 论文
latex-gallery-official = 官方模版
latex-gallery-hidden = 已隐藏：本机 TeX 中没有对应文档类的模版
latex-gallery-create-fetch = 下载 style 文件并新建
latex-gallery-own-style = 用我自己的 style 文件…
latex-gallery-venue-note = 会议的 style 文件由会议自己发布，没有任何许可声明，所以一个都不随 App 分发。选中一个会议，它的 style 文件会下载进论文文件夹；也可以指定你已经下载好的那一份。
latex-gallery-license = 文档类许可：
latex-gallery-source = 来源
latex-new-default = 未命名论文
latex-not-text = 用对应的应用打开
latex-tpl-neurips = NeurIPS，单栏版心、正文两栏。加 [final] 之前是匿名并带行号的投稿版。style 文件来自 neurips.cc。
latex-tpl-icml = ICML，两栏，含会议要求的 impact statement。加 [accepted] 之前是匿名版。style 文件来自 icml.cc。
latex-tpl-iclr = ICLR，单栏。取消注释 \iclrfinalcopy 之前作者是隐藏的。style 文件来自会议的模板仓库。
latex-tpl-acl = ACL、EMNLP、NAACL、EACL 和 Findings 共用一份 style 文件，含会议要求的 limitations 一节。style 文件来自 acl-org。
latex-tpl-aaai = AAAI，两栏。它的 style 文件不允许改动，也不能和 hyperref 一起用。Author Kit 来自 aaai.org。
latex-tpl-colm = COLM（语言模型会议），单栏、带行号。把 [submission] 换成 [final] 之前是匿名版。style 文件来自会议的模板仓库。
latex-tpl-arxiv = 单栏预印本，页眉带一条预印本横线。只用 TeX Live 自带的宏包。
latex-tpl-elsarticle = Elsevier 期刊，单栏预印本格式，编号引用。
latex-tpl-cas-dc = Elsevier 现行排版格式，双栏。elsarticle 是预印本格式。
latex-tpl-ieee-conference = IEEE 会议论文，双栏。
latex-tpl-ieee-journal = IEEE Transactions 与期刊，双栏。
latex-tpl-acmart = ACM 会议（sigconf），双栏。
latex-tpl-llncs = Springer 计算机科学讲义（LNCS）。
latex-tpl-jmlr = JMLR 期刊；加 [wcp] 类选项即为 PMLR 会议论文集。
latex-tpl-oup = 牛津大学出版社期刊：Bioinformatics、NAR 等。
latex-tpl-nature = Nature 投稿版式：双倍行距、上标引用、Methods 放在正文之后。社区文档类，非 Nature 官方。
latex-tpl-achemso = ACS 期刊；把 journal= 改成 JACS、Nano Letters 等。
latex-tpl-apa7 = APA 第 7 版稿件，biblatex-apa 参考文献（Biber）。
latex-tpl-revtex = APS（Physical Review）与 AIP 期刊。
latex-tpl-aastex = AAS 期刊：ApJ、AJ、ApJL、ApJS、PSJ。
latex-tpl-mnras = 英国皇家天文学会月报（MNRAS），双栏。
latex-tpl-amsart = AMS 数学期刊，定理环境已配好。
latex-tpl-article = 不带任何出版社样式：还没定投哪儿的时候，先写起来。
latex-tpl-ctexart = 中文期刊论文，GB/T 7714 参考文献。XeLaTeX 编译。
latex-tpl-ctexthesis = 中文学位论文：封面、中英文摘要、章节。XeLaTeX 编译。
latex-synctex-forward = 在 PDF 中定位
latex-synctex-miss = 请先编译：这一行在 PDF 里还找不到位置
latex-hint-label = 提示：
latex-issue-inside = 出错于
latex-ai-unknown-cite = 引用了本论文任何 .bib 里都没有的 key（很可能是编造的，接受前请核实）：
latex-hint-undefined-cs = LaTeX 不认识这个命令：检查拼写，或在导言区用 \usepackage 加载定义它的宏包。
latex-hint-undefined-cs-named = LaTeX 不认识 { $cmd }：检查拼写，或在导言区用 \usepackage 加载定义它的宏包。
latex-hint-unicode = pdfLaTeX 无法排版“{ $char }”。含中文时，请把 TeX 引擎换成 XeLaTeX，并加上 \usepackage[UTF8]{"{"}ctex{"}"}；其他符号请改用对应的 LaTeX 命令。
latex-hint-missing-dollar = 数学符号（_、^、\alpha 等）写在了数学模式之外：放进 $…$ 里；正文里的下划线要写成 \_。
latex-hint-file-not-found = 找不到 { $file }。若是宏包，请用 TeX Live Utility（或 tlmgr install）安装；若是你自己的文件，检查路径和扩展名。
latex-hint-env-undefined = 没有“{ $env }”这个环境：检查拼写，或加载定义它的宏包。
latex-hint-begin-end = \begin{"{"}{ $begin }{"}"} 被 \end{"{"}{ $end }{"}"} 结束了：此前漏写或写错了某个 \end。
latex-hint-ampersand = & 只用于表格或对齐环境里分列；正文中的 & 要写成 \&。
latex-hint-braces = 花括号不配对：这一行附近少了或多了 {"{"} 或 {"}"}。
latex-hint-runaway = 某个命令的参数没有闭合（通常是漏了 {"}"}），TeX 一直读到了段落或文件末尾。
latex-hint-no-line = \\ 用在了没有文字可换行的地方：删掉它；另起一段只需空一行。
latex-hint-citation = 本论文的 .bib 里没有“{ $key }”：检查拼写，或把这篇文献加入项目（refs.bib 会随之更新）。
latex-hint-reference = 没有 \label{"{"}{ $key }{"}"}：检查拼写；刚加的标签需要再编译一次。
latex-hint-bib-missing = 找不到参考文献库 { $file }：检查 \bibliography 或 \addbibresource 里的文件名。
latex-hint-font = 这台电脑没有安装字体“{ $font }”：换成已安装的字体，或去掉这项字体设置。
latex-hint-capacity = TeX 内存耗尽，几乎总是某个宏在调用自己：检查最近的改动。
home-filter-projects =
    .placeholder = 筛选项目
home-filter-none = 没有匹配的项目
home-open-library = 在文献库中打开
home-project-more = 更多项目操作
home-meta-works = { $count ->
    [0] 还没有作品
   *[other] { $count } 个作品
}
home-meta-subprojects = { $count } 个子项目
home-meta-modified = 更新于 { $date }
home-create-note = 笔记
home-create-note-tip = 块编辑器笔记，插入的引用可以跳回文献库。
home-create-doc = 文档
home-create-doc-tip = 项目 office/ 文件夹里的 Word 文档。
home-create-canvas = 画布
home-create-canvas-tip = 无限画布：把图、摘录和想法并排摆开。
home-create-draw = 绘图
home-create-draw-tip = 插图、海报和示意图（.svg），自带模版和图标库。
home-create-latex = 写论文
home-create-latex-tip = 从模版新建 LaTeX 论文，用本机的 TeX 编译。
home-create-find-papers-tip = 搜索论文并导入到这个项目。
home-create-studio = 设计
home-create-studio-tip = Studio：用项目里的文献和笔记做图、海报和幻灯片。
home-create-code = 代码
home-create-code-tip = 在项目的 code/ 文件夹里打开代码工作区，可调用本机的智能体。
home-create-more = 更多
home-create-more-tip = 表格、幻灯片、导入 Office 文件、项目报告
home-create-sheet = 表格
home-create-slides = 幻灯片
home-create-import = 导入 Word / Excel / PPT…
home-create-report = 项目报告
home-works-title = 作品 · { $count }
home-works-all = 显示全部 { $count } 个
home-works-fewer = 收起
home-kind-all = 全部
home-kind-notes = 笔记
home-kind-office = 文档
home-kind-canvas = 画布
home-kind-draw = 绘图
home-kind-latex = 论文稿
home-kind-studio = 设计
home-kind-code = 代码
home-kind-data = 数据
home-start-title = 从这里开始
home-start-body = 这个项目里还没有作品。用上面的按钮新建第一件，或者先去找论文。

## AI 笔记本布局（来源、对话、通读与检索）

ai-thread-notebook-conversations = 对话
ai-thread-notebook-more = 更多
    .title = 这个项目的更多操作
ai-thread-notebook-scope = 正在使用 { $total } 篇来源中的 { $included } 篇
ai-thread-notebook-select-all = 全部使用
ai-thread-notebook-select-none = 全部不用
ai-thread-notebook-include =
    .title = 回答时使用这篇来源
ai-thread-notebook-no-sources = 这个项目里还没有文献。先从文献库加入一些，再来这里提问。
ai-thread-notebook-none-selected = 所有来源都已关闭。请在左侧至少勾选一篇再提问。
ai-thread-notebook-mode-read = 通读全部来源
ai-thread-notebook-mode-search = 检索相关段落
ai-thread-notebook-mode-read-hint = 完整读完每篇来源再回答：适合比较与综述，但来源太多时可能读不全。
ai-thread-notebook-mode-search-hint = 只找出与问题相关的段落：适合在很多文献里查细节，但可能漏掉上下文。
ai-thread-notebook-cap-read = 比较几篇文献，找出共识与分歧，概括一个主题。
ai-thread-notebook-cap-search = 在很多来源里查某个说法出自哪篇、哪一页。
ai-thread-notebook-cap-synthesis = 把整个项目写成一篇文献综述，存为笔记。
ai-thread-notebook-synthesis-label = 写成：
# Present in en-US only until now; the notebook showed them in English
ai-notebook-figure-to-canvas = 放到画布
    .title = 把这张图放到笔记本的画布上，和其他文献的图放在一起
ai-notebook-canvas-unavailable = 没能为这个笔记本创建画布。
ai-notebook-runs = 智能体运行记录
ai-notebook-open-coding = 在代码工作区中打开这个项目
ai-notebook-designs = Studio
ai-notebook-open-studio = 打开Studio
ai-notebook-keep-design = 存入文献库
    .title = 把这个设计作为附件存进笔记本所在的分类
ai-notebook-keep-design-failed = 没能保存这个设计。
office-ai-action-create = AI 创作
office-ai-action-smart-edit = 智能编辑
office-ai-action-continue = 续写
office-ai-action-proofread = 校对
office-ai-action-rewrite3 = 3 个版本
office-ai-action-translate = 平行翻译
office-ai-action-summarize = 总结
office-ai-action-chat = 与文档对话
office-ai-action-format = AI 排版
office-ai-action-cite-menu = 引用
office-ai-action-polish = 润色
office-ai-action-shorten = 精简
office-ai-action-expand = 扩写
office-ai-action-rework = 改写
office-ai-action-synonyms = 同义替换
office-ai-action-academic = 学术化
office-ai-action-formal = 正式化
office-ai-action-paraphrase = 改述
office-ai-action-insert-citation = 插入引用…
office-ai-action-suggest-citations = 为所选论断推荐文献
office-ai-action-bibliography = 插入 / 更新参考文献
office-ai-action-restyle-citations = 统一引用格式
office-cite-style-menu = 引用样式
office-cite-style-ieee = IEEE：编号 [1]
office-cite-style-apa = APA：（作者，年份）
office-cite-style-chicago-author-date = Chicago：（作者 年份）
office-cite-style-chicago-notes = Chicago：脚注
office-cite-restyled = { $count } 处引用待改为文档格式，请在旁边逐条确认
office-cite-restyled-none = 所有引用都已是文档的格式
office-ai-more = 更多
office-ai-hint = 按两下 Control 或 ⌘J，让 AI 帮你写
office-ai-empty-document = 先写点内容，或者用 AI 创作
office-ai-summary-title = 总结
office-ai-insert-pending = 插入（待审）
office-ai-create-placeholder = 说说要写什么，或者从下面选一个场景
office-ai-create-go = 开始写
office-ai-create-empty = 选一个场景，或者写下你的要求
office-ai-favorites = 我的收藏
office-ai-scenarios = 学术场景
office-ai-my-instructions = 我的指令
office-ai-manage = 管理指令菜单
office-ai-favorite = 收藏
office-ai-instruction-title = 名称
office-ai-instruction-prompt = 希望 AI 怎么做
office-ai-remove = 删除
office-ai-new-instruction = 新建指令
office-ai-chat-placeholder = 问问这篇文档或项目里的文献
office-ai-chat-send = 提问
office-ai-chat-empty = 关于这篇文档和项目里的文献，什么都可以问
office-ai-scenario-abstract = 摘要
office-ai-scenario-introduction = 引言
office-ai-scenario-review = 文献综述
office-ai-scenario-methods = 研究方法
office-ai-scenario-results = 结果描述
office-ai-scenario-discussion = 讨论
office-ai-scenario-conclusion = 结论
office-ai-scenario-outline = 论文大纲
office-ai-scenario-proposal = 开题报告
office-ai-scenario-grant = 基金申请书
office-ai-scenario-grant-nsfc-basis = 国自然：立项依据
office-ai-scenario-grant-nsfc-content = 国自然：研究内容与目标
office-ai-scenario-grant-nsfc-plan = 国自然：研究方案与可行性
office-ai-scenario-grant-nsfc-innovation = 国自然：特色与创新
office-ai-scenario-grant-nsf-summary = NSF：Project Summary
office-ai-scenario-grant-nsf-description = NSF：Project Description
office-ai-scenario-response = 审稿意见回复
office-ai-scenario-cover-letter = Cover letter
office-ai-scenario-talk = 会议报告讲稿
office-ai-scenario-lab-meeting = 组会汇报
review-whole-document = 整篇文档
review-kind-polish = 润色
review-kind-shorten = 精简
review-kind-expand = 扩写
review-kind-rework = 改写
review-kind-synonyms = 同义替换
review-kind-academic = 学术化
review-kind-formal = 正式化
review-kind-continue = 续写
review-kind-translate = 翻译
review-kind-summary = 总结
review-kind-chat = 来自对话
review-kind-create = AI 创作
review-kind-format = 排版
review-kind-cite-style = 引用格式
office-format-original = 原来的样式
office-format-reason = 字体、行距、标题和页边距
office-format-sample-named = 同 { $name }
office-format-before = 现在
office-format-after = 排版后
office-format-detect-headings = 让 AI 识别写成正文的标题
office-format-apply = 应用（可在修订里拒绝）
office-format-apa = APA 7
office-format-apa-field = 心理学、社会科学、商科
office-format-chicago = Chicago
office-format-chicago-field = 历史、艺术、人文
office-format-ieee = IEEE
office-format-ieee-field = 工程、计算机
office-format-mla = MLA
office-format-mla-field = 语言与文学
office-format-gbt7714 = GB/T 7714
office-format-gbt7714-field = 中文学位论文与期刊
office-format-nature = Nature
office-format-nature-field = 自然科学
office-format-sample = 按样例排版
office-format-sample-field = 照着你已有的 .docx 排
office-format-sample-heading = 标题
office-format-sample-body = 文档的正文会显示在这里。

## One interface language everywhere (ui/i18n/i18n.js)
coding-tab-title = 代码工作区 · { $name }
coding-fallback-blank = 工作台没能在 { -app-name } 里显示出来。可以在浏览器或外部代码工作区中打开。
coding-fallback-open-browser = 在浏览器中打开工作台
coding-fallback-open-external = 打开外部代码工作区
coding-fallback-retry = 重新启动
coding-fallback-retry-hint = 「重新启动」会重新查找编程工作台的服务，把它启动起来，再打开这个项目。
coding-fallback-no-shell = 编程工作台没能启动：找不到它的程序。它不在安装好的 { -app-name } 里，而在源代码目录的 features/experiment/coding/shell 下。点「选择位置…」选中那个文件夹（或整个源代码目录），以后会记住。
coding-fallback-shell-moved = 编程工作台没能启动：它的程序已经不在 { $path } 了，可能被移动过。点「选择位置…」重新选一下它的文件夹。
coding-fallback-locate = 选择位置…
coding-fallback-locate-title = 选择源代码目录，或其中的 features/experiment/coding/shell 文件夹
coding-fallback-locate-wrong = 这个文件夹里没有编程工作台（scripts/code-server.sh）。请选源代码目录，或其中的 features/experiment/coding/shell 文件夹。
coding-restarting = 编程工作台意外退出了，正在重新启动…
coding-close-unsaved-title = 有未保存的修改
coding-close-unsaved-message = 编程工作台里有文件的修改还没保存。现在关闭，这些修改会丢失。
coding-close-unsaved-close = 不保存，直接关闭
canvas-tab-title = 画布 — { $title }
canvas-tab-untitled = 画布

ai-thread-retry = 再试一次
review-all-done = 修订都处理完啦

## 论文智能体（Paper2Agent）：features/library/ui/paperAgentsUI.js
paper-agent-section =
    .label = 论文智能体
paper-agent-sidenav =
    .tooltiptext = 论文智能体
project-panel-paper-agents = 论文智能体
paper-agent-badge = 可复现 { $passed }/{ $total }
paper-agent-badge-unverified = 尚未验证
paper-agent-no-project = 把这篇论文放进一个项目，才能生成智能体：代码会在项目的 code 文件夹里搭建。
paper-agent-empty = 把这篇论文变成智能体：它公开的代码变成工具，每个工具都用论文报告的数字来检验。
paper-agent-build = 生成论文智能体
paper-agent-continue = 继续构建
paper-agent-open-builder = 打开构建器
paper-agent-reverify = 重新验证
paper-agent-verify = 运行复现测试
paper-agent-open-folder = 打开文件夹
paper-agent-last-verified = 验证于 { $time }
paper-agent-built-by = 由 { $agent } 构建
paper-agent-stage-new = 尚未开始
paper-agent-stage-links = 已找到链接
paper-agent-stage-results = 已提取结果
paper-agent-stage-built = 已构建，未验证
paper-agent-stage-tested = 已验证
paper-agent-tool-pass = 已复现
paper-agent-tool-fail = 未能复现
paper-agent-tool-untested = 未测试
paper-agent-tool-exposed = 已公开
paper-agent-test-pass = 通过
paper-agent-test-fail = 不符
paper-agent-test-error = 出错
paper-agent-test-untested = 未运行
paper-agent-try = 试用工具
paper-agent-try-run = 运行
paper-agent-close =
    .title = 关闭
paper-agent-builder-title = 论文智能体
paper-agent-step-links = 代码与数据链接
paper-agent-step-results = 论文报告的结果（标准答案）
paper-agent-step-build = 用本地智能体构建
paper-agent-step-verify = 复现测试
paper-agent-step-expose = 公开工具
paper-agent-state-todo = 待办
paper-agent-state-done = 完成
paper-agent-state-running = 进行中
paper-agent-links-hint = 从论文正文中找到的链接，“代码/数据可用性”一节里的排在前面。取消勾选不属于本文代码或数据的链接；缺了的可以手动添加。
paper-agent-find-links = 查找链接
paper-agent-find-links-again = 重新查找
paper-agent-add-link = 添加链接
paper-agent-confirm-links = 确认链接
paper-agent-no-links = 正文里没有找到代码或数据链接。如果你知道，可以手动添加。
paper-agent-link-in-section = 可用性声明
paper-agent-kind-code = 代码
paper-agent-kind-data = 数据
paper-agent-results-hint = 论文报告的数字，测试必须复现它们。请逐条对照论文核对；容差单位是 %（或 ± 绝对值）。
paper-agent-extract = 提取结果
paper-agent-extract-again = 重新提取
paper-agent-add-result = 添加结果
paper-agent-confirm-results = 确认结果
paper-agent-result-claim =
    .placeholder = 测量的是什么
paper-agent-result-value =
    .placeholder = 数值
paper-agent-result-unit =
    .placeholder = 单位
paper-agent-result-tolerance =
    .placeholder = 容差 %
paper-agent-result-where =
    .placeholder = 图/表，页码
paper-agent-build-hint = 你的本地编程智能体只在项目 code 文件夹里这篇论文的目录中工作：克隆代码、建立隔离环境（绝不装到系统里）、把主要分析包装成工具并编写复现测试。每一步都有记录。
paper-agent-start-build = 开始构建
paper-agent-rebuild = 重新构建
paper-agent-stop = 停止
paper-agent-built-summary = { $tools } 个工具，{ $tests } 个测试 -- 由 { $agent } 于 { $time } 构建
paper-agent-verify-hint = 用测试输入逐个运行工具，把输出与论文里的数字比较。
paper-agent-expose-hint = 只有测试通过的工具才能公开。公开的工具可以在对话、跨论文分析中调用，也可以由本地智能体通过 MCP 调用。
paper-agent-expose = 公开所选工具
paper-agent-confirm-build-title = 让 { $agent } 处理这篇论文？
paper-agent-confirm-build-message = { $agent } 会克隆论文的代码、下载所需数据，在这篇论文的目录里安装隔离环境并运行代码。不会装任何东西到系统里。你可以随时停止。
paper-agent-confirm-build-accept = 开始
paper-agent-confirm-verify-title = 运行复现测试？
paper-agent-confirm-verify-message = { $count } 个测试会在这台电脑上、论文目录里运行智能体写的代码。
paper-agent-confirm-verify-accept = 运行测试
paper-agent-confirm-run-title = 运行这些工具调用？
paper-agent-confirm-run-message = { $count } 个已验证的工具会在这台电脑上运行。每次运行的输入和输出都会记录下来。
paper-agent-confirm-run-accept = 运行
paper-agent-finding-links = 正在从论文里找代码和数据链接…
paper-agent-extracting = 正在从论文里读取报告的数字…
paper-agent-building = { $agent } 正在构建智能体…
paper-agent-built = 构建完成：{ $tools } 个工具，{ $tests } 个测试。下一步运行测试。
paper-agent-build-stopped = 已停止。目前有 { $tools } 个工具、{ $tests } 个测试。
paper-agent-verifying = 正在运行复现测试…
paper-agent-verifying-n = 正在运行第 { $n }/{ $total } 个测试…
paper-agent-exposed-n = 已公开 { $count } 个工具
paper-agent-no-agent = 没有找到本地编程智能体（Claude Code、Codex 等）。请安装一个，或在 设置 → AI 中选择。
paper-agent-error = 出错了：{ $message }
paper-agent-project-title = 论文智能体
paper-agent-project-sub = 项目：{ $project }
paper-agent-project-empty = 这个项目里还没有论文生成智能体。打开一篇论文，在条目面板里点“生成论文智能体”。
paper-agent-exposed-count = 已公开 { $count } 个工具
paper-agent-cross = 跨论文分析
paper-agent-question-label = 你的问题或假设
paper-agent-question-placeholder =
    .placeholder = 例如：论文 A 的效应在论文 B 的数据上还成立吗？
paper-agent-plan = 规划
paper-agent-plan-head = 拟调用的工具
paper-agent-plan-hint = 还没有运行任何东西。取消不需要的调用、修改参数，然后批准。
paper-agent-plan-empty = 模型没有为这些工具提出调用。
paper-agent-planning = 正在规划要调用哪些工具…
paper-agent-run-plan = 批准并运行
paper-agent-running = 运行中…
paper-agent-running-n = 正在运行第 { $n }/{ $total } 个调用…
paper-agent-ran = { $total } 个调用中 { $ok } 个成功
paper-agent-result-head = 结果
paper-agent-run-id = 运行 { $id }
paper-agent-save-hypothesis = 保存为假设
paper-agent-show-canvas = 在画布中展示
paper-agent-hypothesis-saved = 已存入项目规划：{ $title }
paper-agent-check-quote-missing = 原文中找不到这句引文，请对照 PDF 核对
paper-agent-check-quote-none = 没有给出原文引文，请对照 PDF 核对
paper-agent-check-value-missing = 原文中找不到这个数字
paper-agent-results-unchecked = 有 { $count } 条结果在论文原文里找不到，确认前请对照 PDF 核对。
paper-agent-built-dropped = 构建完成：{ $tools } 个工具，{ $tests } 个测试。另有 { $dropped } 个期望值没有对应已确认的结果，已丢弃。下一步运行测试。
paper-agent-summary-no-runs = 没有一个工具运行成功，无从总结。请看下面的错误。
paper-agent-summary-unknown-citations = 总结引用了 { $tags }，但它不是本次分析中的论文。请不要采信这些句子。
paper-agent-locate = 定位原文
    .title = 打开 PDF 并高亮这条结果的原句，对照论文核对数字和页码
paper-agent-return = 回到论文智能体

## 幻灯片、绘图、画布中的 AI 提案（ui/proposals/proposals.js）
proposal-panel-title = AI 提案
proposal-close = 关闭
proposal-accept = 接受
proposal-reject = 拒绝
slides-notes-label = 演讲者备注
slides-notes-placeholder = 这一页要讲什么。会存进 .pptx，PowerPoint 里也能看到
proposal-undo = 撤销
proposal-undo-refused = 之后已经改动过，没法直接撤销。可以手动改回，或者重新让 AI 提议
proposal-accept-all = 全部接受
proposal-reject-all = 全部拒绝
proposal-empty = 暂无待处理的提案。提案会显示在这里，你接受之前不会改动任何内容。
proposal-history = 已处理（{ $count }）
proposal-status-accepted = 已接受
proposal-status-rejected = 已拒绝
proposal-conflict = 它要改动的内容已被删除或已改变，无法按原样应用
proposal-all-done = 提案已全部处理
proposal-thinking = 小灵蛙正在思考…
proposal-go = 开始
proposal-cancel = 取消
proposal-insert-pick-doc = 插入到「{ $project }」的哪个文档？它会作为待接受的修订出现在文档的修订面板中。
proposal-insert-proposed = 已放入文档的修订面板，在那里接受后才会插入。
review-kind-insert = 插入
slides-ai-panel-title = AI 提案
slides-ai-empty = 暂无待处理的提案。新幻灯片、改写和备注会显示在这里，接受后才会改动演示文稿。
slides-ai-toggle = 提案 { $count }
slides-ai-action-outline = 生成大纲→幻灯片
slides-ai-action-polish = 润色
slides-ai-action-shorten = 精简
slides-ai-action-notes = 演讲者备注
slides-ai-action-report = 从论文生成组会汇报
slides-ai-action-theme = 统一风格
slides-ai-outline-title = 这次报告讲什么？
slides-ai-outline-placeholder = 例如：期刊俱乐部 10 分钟报告，主题是睡眠与记忆巩固
slides-ai-outline-go = 生成幻灯片提案
slides-ai-source-prompt = 根据我的描述
slides-ai-source-papers = 根据项目文献
slides-ai-source-doc = 根据文档「{ $title }」
slides-ai-count = 幻灯片数量
slides-ai-default-prompt = 把这些材料整理成一次学术报告。
slides-ai-references = 参考文献
slides-ai-kind-new = 新幻灯片
slides-ai-kind-polish = 润色
slides-ai-kind-shorten = 精简
slides-ai-kind-notes = 演讲者备注
slides-ai-kind-theme = 风格
slides-ai-group-outline = 大纲
slides-ai-group-report = 组会汇报
slides-ai-group-slide = 第 { $n } 页
slides-ai-notes-label = 备注：
slides-ai-no-text = 这一页没有可处理的文字
slides-ai-no-project = 这个演示文稿不在项目中，没有可用的文献
slides-ai-no-papers = 项目里还没有文献
slides-ai-report-title = 组会汇报的主题
slides-ai-report-placeholder = 例如：最近三篇论文对睡眠中记忆重放的结论
slides-ai-report-go = 生成汇报提案
slides-ai-theme-title = 为整份演示文稿选择风格
slides-ai-theme-sample = 标题
slides-ai-theme-sky = 天空蓝
slides-ai-theme-butter = 奶油黄
slides-ai-theme-pink = 樱花粉
slides-ai-theme-lavender = 薰衣草
slides-ai-theme-matcha = 抹茶绿
slides-ai-theme-tangerine = 橘子橙
slides-ai-theme-night = 夜间
slides-ai-unsupported = 来源里没有这些数字：{ $figures }。接受前请对照论文核实。
slides-ai-unknown-cites = 已删去 { $cites }：模型引用了没有提供给它的论文。
slides-ai-uncited = 这一页没有引用任何论文。只有当它是你自己的观点时再接受。
slides-export-pdf = 导出 PDF
slides-pdf-empty = 这份幻灯片还没有可导出的页面。
slides-pdf-failed = PDF 没能生成。
draw-ai-panel-title = AI 绘图
draw-ai-empty = 暂无待处理的提案。AI 提出的图会以虚线“幽灵层”显示在画面上，接受后才会放进绘图。
draw-ai-toggle = AI { $count }
draw-ai-action-figure = 描述生成图
draw-ai-action-improve = 改进所选
draw-ai-action-caption = 图注
draw-ai-figure-title = 描述你要的图
draw-ai-figure-placeholder = 例如：实验流程图：招募 → 随机分组 → 睡眠 / 清醒 → 记忆测试
draw-ai-figure-go = 生成提案
draw-ai-chip-schematic = 机制示意图
draw-ai-chip-schematic-prompt = 机制示意图：主要组成部分画成带标签的图形，用箭头表示它们之间的作用。
draw-ai-chip-flowchart = 流程图
draw-ai-chip-flowchart-prompt = 研究设计的流程图，从左到右逐步展示。
draw-ai-chip-abstract = 图文摘要
draw-ai-chip-abstract-prompt = 图文摘要：左边是研究问题，中间是方法，右边是主要发现。
draw-ai-chip-timeline = 时间轴
draw-ai-chip-timeline-prompt = 实验步骤的时间轴，标出各个时间点。
draw-ai-improve-title = 所选内容要怎样改？
draw-ai-improve-placeholder = 例如：对齐方框、换成主题配色、标签更清楚
draw-ai-improve-default = 对齐、改用主题配色，并让标签更清楚
draw-ai-improve-go = 生成提案
draw-ai-kind-figure = 图
draw-ai-kind-improve = 改进所选
draw-ai-kind-caption = 图注
draw-ai-no-svg = AI 没有返回可用的图
draw-ai-no-selection = 请先选中绘图中的一个元素
draw-ai-empty-drawing = 请先画点什么
draw-ai-check-unsupported = 这些数字在来源里找不到，使用前请核对：{ $numbers }
draw-ai-check-no-sources = 没有列出来源：图中的标签和数字无法追溯，使用前请核对。
draw-ai-check-unknown-sources = 引用的条目不在文献库里：{ $keys }
draw-ai-check-sources = 来源：{ $sources }
draw-save-failed-title = 绘图没有保存
draw-save-failed = 无法写入 { $path }。问题解决之前，新的改动不会保存到磁盘。
canvas-ai-panel-title = 画布 AI
canvas-ai-empty = 暂无待处理的提案。AI 提出的笔记、分组和连线列在这里，接受后才会放到画布上。
canvas-ai-action-summarize = 总结所选
canvas-ai-action-cluster = 便签分组
canvas-ai-action-links = 建议连线
canvas-ai-action-mindmap = 从项目文献生成思维导图
canvas-ai-action-questions = 生成研究问题
canvas-ai-kind-summary = 总结
canvas-ai-kind-group = 分组
canvas-ai-kind-link = 连线
canvas-ai-kind-branch = 思维导图分支
canvas-ai-kind-question = 研究问题
canvas-ai-select-notes = 请先选中要总结的笔记
canvas-ai-need-notes = 请先在画布上放几条有文字的笔记
canvas-ai-no-project = 这张画布不在项目中，没有可用的文献
canvas-ai-no-papers = 项目里还没有文献
ai-figures-label = 图 { $number } · 第 { $page } 页
ai-figure-title = 图 { $number }
home-create-paper-agents-tip = 把带代码的论文变成经过复现测试、可以调用的工具，并跨论文提问。

ai-convert-menu =
    .label = AI
ai-convert-to-pptx =
    .label = 转换为演示文稿 (PPTX)…
ai-convert-to-docx =
    .label = 转换为 Word 报告 (DOCX)
ai-convert-to-review =
    .label = 生成文献综述 (DOCX)
ai-convert-writing = 正在撰写文档…
ai-convert-no-papers = 这里没有可以转换的文献。
ai-convert-no-collection = 请先把这些文献放进一个分类 -- 文档会保存在该分类的项目文件夹里。
ai-convert-failed = 转换失败

## 绘图、文档、幻灯片旁的智能体面板
agent-toggle = AI 助手
agent-title-draw = AI 绘图
agent-title-doc = AI 写作
agent-title-slides = AI 演示文稿
agent-placeholder = 描述你想要的内容…
agent-placeholder-draw = 描述这张图：要表达什么、参考哪些论文或主图…
agent-placeholder-doc = 描述这份文档：用途、章节、用哪些论文…
agent-placeholder-slides = 描述这次报告：听众、时长、要展示哪些图…
agent-picker = 智能体
agent-send = 发送
agent-stop = 停止
agent-preparing = 正在准备项目…
agent-unavailable = { $name }（未安装）
agent-none = 没有找到本地智能体。安装 Claude Code、Codex 或 OpenCode 后再打开这个面板。
agent-context-papers = { $count } 篇文献
agent-context-figures = { $count } 张主图
agent-empty = 智能体在这个项目的文件夹里工作，能看到项目的文献和主图。写下你想要的，或从下面的建议开始。
agent-starting = 正在启动…
agent-working = 正在工作…
agent-done = 完成
agent-ended = 已结束（{ $status }）
agent-no-output = 智能体结束了，但没有写出文件。
agent-failed = 智能体没能运行。请在 设置 → AI 里检查智能体。
agent-step-file = { $tool } · { $file }
agent-action-insert = 插入到绘图
agent-action-open = 打开
agent-action-reveal = 在访达中显示
agent-suggest-doc-review = 文献综述
agent-suggest-doc-review-prompt = 为这个项目的文献写一篇综述：跨论文的主题、共识与分歧、研究空白和结论。插入最有信息量的主图并配图注。
agent-suggest-doc-report = 论文报告
agent-suggest-doc-report-prompt = 为每篇论文写结构化报告：研究问题、方法、关键结果（给出数字）、局限，最后做简短综合。
agent-suggest-doc-methods = 方法对比
agent-suggest-doc-methods-prompt = 用表格对比这些论文的方法（数据、模型、测量、样本量），再讨论各自的取舍。
agent-suggest-slides-talk = 组会汇报
agent-suggest-slides-talk-prompt = 用项目里的论文做一份 10–12 页的组会汇报：研究动机、方法、围绕主图展开的结果、要点和开放问题。
agent-suggest-slides-figures = 主图讲解
agent-suggest-slides-figures-prompt = 每张主图一页：图放大、一句话结论、标注来源论文。
agent-suggest-slides-poster = 学术海报
agent-suggest-slides-poster-prompt = 设计一页学术海报（A0 竖版），概括这个项目，围绕最有力的主图展开。

toolbar-collection-docx =
    .tooltiptext = 用选中的文献（或整个分类）生成 Word 文档，由 AI 助手撰写
toolbar-collection-pptx =
    .tooltiptext = 用选中的文献（或整个分类）生成演示文稿，带上它们的主图
toolbar-project-page =
    .tooltiptext = 本分类的项目页
sidenav-convert-docx =
    .tooltiptext = 用这篇文献生成 Word 文档
sidenav-convert-pptx =
    .tooltiptext = 用这篇文献生成演示文稿
agent-convert-papers = 只使用这几篇文献：

## Translations that were missing (the UI showed them in English)
collections-menu-clear-all-last-read =
    .label = 清除所有“上次阅读”日期…
recently-read-clear-all-confirm = 这个文库里所有的“上次阅读”日期都会被清除。
fulltext-indexing-progress-title = 正在建立索引
fulltext-indexing-progress-message = 索引完成前，全文搜索结果可能不完整。
view-ai-pane =
    .label = AI 问答面板
ai-ask-pane-empty = 开始一段对话，向你的文库提问。
ai-ask-pane-new = 新对话
ai-ask-pane-send = 提问
ai-ask-pane-pick = 选择对话…
ai-ask-web-mode = 检索文献
ai-ask-save-to-library = 保存到文库
ai-ask-saved-to-library = 已保存
ai-ask-save-answer = 保存回答
ai-ask-answer-saved = 已保存
ai-ask-about-selection = 就所选内容提问
ai-ask-scope-library = 整个文库
ai-ask-scope-untitled = 未命名对话
ai-ask-scope-n-items = { $items } 个条目
ai-ask-scope-notice = 仅元数据和摘要
ai-figure-walkthrough = 带我读这张图
ai-figure-generating = 正在读图…
ai-figure-failed = 没能读懂这张图，请再试一次。
ai-figure-close = 关闭
ai-figures-section = 主图
ai-figures-none = 这个条目里还没有找到图。
ai-figures-not-yet = 还没有提取过这个条目的图。
ai-figures-extract = 提取主图
section-ai-figures =
    .label = 主图
slides-title = 幻灯片
slides-present = 放映幻灯片
slides-no-frames = 这块画布还没有画框。用画布工具栏里的“画框”工具画一个，它就成了一页幻灯片。
slides-not-ready = 画布还在加载，请稍后再试。
slides-present-count = 放映幻灯片（{ $count }）
    .title = 放映这块画布上的 { $count } 个画框
slides-present-empty = 还没有画框
    .title = 用画布工具栏里的“画框”工具画一个，它就成了一页幻灯片
studio-starting = 正在启动Studio…
studio-unavailable = 没有安装Studio。
studio-extracting-figures = 正在提取主图… { $done }/{ $total }
menu-tools-design-studio =
    .label = Studio
menu-tools-design-studio-item =
    .label = 用所选条目做设计
menu-tools-design-studio-no-item = 请先选中一个普通条目。Studio会从它的标题和摘要开始。
menu-tools-studio-deck =
    .label = 生成学术幻灯片（带主图）
studio-deck-no-scope = 请选中一篇论文或一个分类。幻灯片会用它们的正文和主图来做。
note-ask-title = 问问文库
note-ask-prompt = 你想知道什么？回答会写进这条笔记，并标注出自哪篇论文。
note-ask-working = 正在阅读文库…
note-ask-no-scope = 先打开一个项目或选中一个分类，才有内容可读。

ai-synthesis-literature-review = 文献综述
ai-synthesis-research-gaps = 研究空白
ai-synthesis-summary = 摘要
ai-synthesis-key-insights = 关键洞见
ai-synthesis-outline = 结构提纲
ai-synthesis-methodology-critique = 方法学评析

ai-figure-zoom-in =
    .title = 放大（+）
ai-figure-zoom-out =
    .title = 缩小（−）
ai-figure-zoom-fit = 适合
    .title = 显示整张图（0）
ai-figure-zoom-fit-tip =
    .title = 显示整张图
ai-figure-steps-toggle = 全部讲解
    .title = 在图旁边按顺序列出每一步
ai-figure-step-prev =
    .title = 上一步（←）
ai-figure-step-next =
    .title = 下一步（→）
ai-figure-pins-toggle = 标记
    .title = 显示或隐藏图上的编号标记（H）
agent-suggestions-title = 从这里开始

## The project files pane under the item list (projectFilesPane.js)
project-files-up = ↑
    .title = 上一级文件夹
project-files-refresh = ↻
    .title = 刷新
project-files-reveal = 在访达中显示
    .title = 在访达中显示这个文件夹
project-files-no-project = 选择一个项目，查看它的文件夹
project-files-not-project = “{ $name }”还没有项目文件夹
project-files-make-project = 设为项目
project-files-empty = 这里还没有文件
project-files-elsewhere = 位于 { $folder }

## 内置浏览器 (features/capture/browser/)

web-browser-action = 浏览器
home-create-browser-tip = 用学校机构权限浏览期刊，打开的 PDF 自动存进这个项目。
web-browser-tab-title = 浏览器
web-browser-back = ←
    .title = 后退
web-browser-forward = →
    .title = 前进
web-browser-reload = ↻
    .title = 刷新
web-browser-stop = ✕
    .title = 停止
web-browser-url-placeholder =
    .placeholder = 网址、DOI，或在 Google Scholar 中搜索
web-browser-get-pdf = 通过机构获取 PDF
    .title = 通过你所在机构的图书馆（LibKey）查找这篇文章的全文
web-browser-save-pdf = 保存 PDF
    .title = 把这个页面提供的 PDF 存进项目
web-browser-institution = 机构
web-browser-batch-start = 批量机构下载
web-browser-batch-stop = 停止批量下载
web-browser-batch-status = 批量机构下载：{ $message }
web-browser-batch-no-project = 请先在某个项目里打开这个标签页。
    .title = 选择用于 LibKey 的机构
web-browser-saving-to = 存入“{ $project }”
web-browser-saving-to-library = 存入我的文库
web-browser-find-related = 找相关文献
web-browser-need-project = 请先选择一个项目，找到的文献才有地方放。
web-browser-open-reader = 打开
web-browser-retry = 重试
web-browser-change = 更改
web-browser-status-institution-found = 已自动识别你的机构：{ $name }，“通过机构获取 PDF”会使用它。
web-browser-status-institution-unknown = 没有唯一匹配“{ $text }”的学校。请输入名称并从列表中选择，或填写 LibKey 编号。
web-browser-dismiss = 关闭
web-browser-status-resolving = 正在通过图书馆查找 { $doi }…
web-browser-status-no-access = 还没有设置机构，无法查找 { $doi }。
web-browser-status-saving = 正在保存 PDF…
web-browser-status-saved = 已把“{ $title }”存入“{ $project }”
web-browser-my-library = 我的文库
web-browser-status-existed = “{ $title }”已经有这份 PDF
web-browser-status-failed = PDF 保存失败：{ $message }
web-browser-status-institution-set = 已设置机构：{ $name }，“通过机构获取 PDF”会使用它。
web-browser-institution-title = 你的机构
web-browser-institution-message = LibKey 会找到你所在图书馆提供的全文。输入学校名称并从列表中选择，或填写 LibKey 编号。也可以留空：在浏览器标签页里通过学校账号登录一次，就会自动识别学校。API token 可不填，图书馆可以向 Third Iron 申请。
web-browser-institution-id = 学校
web-browser-institution-id-placeholder = 例如 Example University，或 LibKey 编号
web-browser-institution-token = API token（可选）

## The project files pane's context menu (projectFilesPane.js)
project-files-menu-new-file =
    .label = 新建文件…
project-files-menu-new-folder =
    .label = 新建文件夹…
project-files-menu-open =
    .label = 打开
project-files-menu-open-system =
    .label = 用默认应用打开
project-files-menu-reveal =
    .label = 在访达中显示
project-files-menu-cut =
    .label = 剪切
project-files-menu-copy =
    .label = 拷贝
project-files-menu-paste =
    .label = 粘贴
project-files-menu-copy-path =
    .label = 拷贝路径
project-files-menu-copy-relative-path =
    .label = 拷贝相对路径
project-files-menu-rename =
    .label = 重命名…
project-files-menu-trash =
    .label = 移到废纸篓
project-files-new-file-title = 新建文件
project-files-new-file-label = 新文件的名称：
project-files-new-folder-title = 新建文件夹
project-files-new-folder-label = 新文件夹的名称：
project-files-rename-title = 重命名
project-files-rename-label = 新名称：
project-files-trash-title = 移到废纸篓
project-files-trash-confirm = 把“{ $name }”移到废纸篓？
project-files-trash-linked = “{ $name }”是资料库里的文件。移走后，它的条目会显示文件缺失，直到你把它放回来。确定移到废纸篓吗？
project-files-exists = “{ $name }”已经存在。

## Project page: work menu, planner keyboard, reports (homeView.js)
home-work-trash-note =
    .label = 移到回收站
home-work-trash-note-title = 删除笔记
home-work-trash-note-confirm = 把笔记“{ $name }”移到回收站？之后可以在回收站里恢复。
home-work-close-tab-first = 这个作品正在标签页里打开，先关掉它的标签页，再重命名或删除。
planner-remove =
    .aria-label = 删除“{ $title }”
    .title = 删除
planner-task-card =
    .aria-label = { $title }。左右方向键移到相邻的列，Delete 键删除。
home-report-busy = 报告还在生成，请等它完成。
home-report-empty = 这个项目里还没有文献，先加入几篇再生成报告。
home-report-saved = 报告已存为笔记，另有一份 HTML 在项目的 reports/{ $file }
ai-synthesis-title-literature-review = 文献综述
ai-synthesis-title-research-gaps = 研究空白
ai-synthesis-coverage-full = 依据：项目中 { $total } 篇文献里的 { $used } 篇（全文）。AI 生成于 { $date }，请核对引用。
ai-synthesis-coverage-mixed = 依据：项目中 { $total } 篇文献里的 { $used } 篇（全文合在一起超出篇幅上限，每篇分到一份：{ $depth }）。AI 生成于 { $date }，请核对引用。
ai-synthesis-depth-full = { $count } 篇读了全文
ai-synthesis-depth-excerpt = { $count } 篇读了开头和结论
ai-synthesis-depth-abstract = { $count } 篇只读了题录和摘要
ai-synthesis-unresolved = 注意：有 { $count } 处引用对应不到项目里的文献，原样保留在正文中，请核对：{ $ids }
ai-synthesis-references = 参考文献
home-show-papers = 查看文献列表
ahafrog-note-kept-version-title = { $title }（外部写入的版本）
ahafrog-note-kept-version-notice = 你编辑这篇笔记时，另一处写入了这个版本。笔记里保留的是你的编辑，这个版本另存在这里，不会丢失。
ai-synthesis-cut-off = 报告写到了模型单次回复的长度上限，在这里中断了。可以减少项目里的文献，或换一个输出上限更大的模型再生成。
home-include-subprojects = 统计和报告包含子项目
home-paper-count-with-subs = { $count } 篇文献（含子项目）
item-menu-split-chapters =
    .label = 按章节拆分
chapter-split-title = 按章节拆分
chapter-split-front-matter = 前置部分
chapter-split-no-file = 这个条目没有可以拆分的 PDF 或 EPUB 文件。
chapter-split-no-chapters = 这本书没有可用的章节信息：PDF 里没有目录（书签），也认不出章节标题页。没有做任何拆分。
chapter-split-failed = 没能拆分这本书
chapter-split-busy = 这本书正在拆分，请等它完成。
chapter-split-preview-title = 把《{ $title }》按章节拆分？
chapter-split-preview-from-outline = 按 PDF 自带的目录，共 { $count } 章。每章会拆成一个单独的 PDF，放在这本书下面。
chapter-split-preview-from-headings = 这个 PDF 没有目录，以下 { $count } 章是从章节标题页识别出来的，拆分前请核对。每章会拆成一个单独的 PDF，放在这本书下面。
chapter-split-preview-pages = 第 { $first }–{ $last } 页 · 共 { $count } 页
chapter-split-preview-pages-done = 第 { $first }–{ $last } 页 · 已拆分
chapter-split-accept = 拆分
chapter-split-done = 已添加 { $count } 章
chapter-split-provenance = 出自《{ $book }》第 { $first }–{ $last } 页（PDF 第 { $start }–{ $end } 页）。
chapter-split-no-chapters-epub = 这本书没有可用的章节信息：EPUB 里没有能分出章节的目录，也认不出章节标题。没有做任何拆分。
chapter-split-epub-preview-from-outline = 按 EPUB 自带的目录，共 { $count } 章。每章会拆成一个单独的 EPUB，放在这本书下面。
chapter-split-epub-preview-from-headings = 这个 EPUB 没有可用的目录，以下 { $count } 章是从章节标题识别出来的，拆分前请核对。每章会拆成一个单独的 EPUB，放在这本书下面。
chapter-split-preview-sections = 共 { $count } 节
chapter-split-preview-sections-done = 已拆分
chapter-split-provenance-epub = 出自《{ $book }》（EPUB 第 { $start }–{ $end } 节）。
