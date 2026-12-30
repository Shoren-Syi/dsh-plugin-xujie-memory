# 安装、升级和回退

## Windows 安装

使用 [最新发布页](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/releases/latest) 的 Windows-x64 ZIP。GitHub 自动生成的 Source code 是源码。Windows 包面向默认路径的 DSH 桌面版、内置的 64 位 Python 3.12 和 PowerShell 7.2+。请先打开过一次 DSH，完全退出后解压并运行 `安装.cmd`。不需要全局 pip 安装。

脚本检查包哈希、试跑模型，通过 DSH 自带的插件命令安装。新版本缓存到 `~/.hippo/packages`。备份目录为 `~/.hippo/upgrade-backups` 下的时间戳子目录，包括已有的默认数据库和找到的配置清单。自定义路径需要自行核实数据库位置，可给 `install-windows.ps1` 传入 `-ProfileName`、`-DshHome`、`-DshApp`、`-PythonExe` 和 `-DataDir`。`-DataDir` 只影响准备目录与备份，实际数据库路径由插件的 `dbPath` 控制。

如果系统策略禁止脚本，先核验发布文件和来源，再按设备管理策略处理。找不到解释器时，先确认 DSH 已初始化主运行时。已有配置中其他插件若缺少本地缓存，DSH 的离线依赖解析也可能失败，可使用 README 中的联网安装方法。

## 核对与回退

重启后在「记忆」确认内核、语义状态。正常聊天后进入「回想记录与评测」看本次带入了哪些内容。需要测量检索时可用预览，不会记作新对话。

回退前完全退出 DSH 和相关内核，另存当前数据库与同名 WAL、SHM 文件及配置。通过 DSH 插件管理器移除本插件并安装需要的旧版本。仅在确需回到旧时间点时，用备份内的 `mem.db` 恢复到空的目标路径，不要混用旧的 WAL 或 SHM。恢复会舍弃备份后的变更。卸载插件不会替你销毁历史数据。

## 包的区别

npm 和源代码不含模型、个人配置、数据库、训练语料、评测题库或运行截图。Windows 离线包额外包含已训练的模型权重、分词器、依赖和相应许可。组件来源见 [notices](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/tree/master/docs/notices)。
