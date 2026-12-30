# 叙界记忆 2.0

![叙界记忆](https://raw.githubusercontent.com/Shoren-Syi/dsh-plugin-xujie-memory/master/docs/assets/hero-banner-zh.svg)

[English](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/blob/master/README.en.md) · [Windows 离线包](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/releases/latest) · [npm](https://www.npmjs.com/package/dsh-plugin-xujie-memory)

给 DeepSeek Harness（DSH）用的长期记忆插件。平时照常聊天，叙界在本机记下明确的事实和偏好。以后换个说法问起，或者在需要相关偏好时，插件会选出少量线索给当前对话。你可以像平时一样纠正它。

## Windows 桌面版

1. 先打开过一次 DSH，并完全退出。建议使用 Windows x64、DSH 0.4.1、DSH 自带的 Python 3.12 x64 和 PowerShell 7.2 或更新版本。
2. 从上方发布页下载名称含 `Windows-x64` 的 ZIP，完整解压后双击 `安装.cmd`。它会校验离线包、试跑中文语义模型、备份已有数据库并安装到 `desktop` 配置。
3. 重新打开 DSH。点侧栏的「记忆」，打开「回想记录与评测」，确认看到「本地语义就绪」。日常使用不需要手动评分。

离线版包含内核依赖和已训练好的中文推理模型，安装记忆组件不需要另买 API。请保留 `~/.hippo/packages` 下的本地安装包。

## 用 DSH 命令行安装轻量版

```sh
dsh plugin --profile desktop add dsh-plugin-xujie-memory@2.0.0
```

使用其他配置时将 `desktop` 换成已有的配置名。重启 DSH。轻量版需要 Python 3.11 或更新版本，建议 3.12。首次安装若缺少内核，在「海马体记忆」设置中点安装并启动。需要中文语义检索时，在「回想记录与评测」点安装本地模型。两个安装步骤需要联网下载依赖。语义组件未就绪时仍可用关键词和同义词。

## 它会记住什么

- 识别用户说出的事实、偏好和约定。问题、假设、引语和敏感内容会尽量跳过。规则可能漏记或误判，重要事项仍需自行核对。
- 结合字词、同义词、本地语义相似度和历史反馈找线索。当前话题没有可靠依据时可以留空。默认每次最多取 3 条摘要，整段记忆预算约 200 个估算 token。
- 对话中明确的确认或纠正会影响下次排序。回答中疑似使用过的内容仅算弱信号，沉默不会直接判定记错。可以查看、撤销、修改或归档。
- 评测只使用本机有依据的反馈。比较原版与混合检索时，临时排除当前问题的反馈。没有样本时不显示虚构分数。

## 费用与隐私

默认的本地模式不额外调用付费模型整理、向量化或评测。DSH 主对话仍按所选服务计费，注入的线索会随提示词发送给该服务。切换到远端抽取或启用外部桥接会改变数据流和费用。

数据库、配置、缓存、待补写记录、备份和导出文件均视为私人资料。常见密钥、邮箱、手机号等会在插件边界尽量遮盖。历史数据库不会被批量改写，遮盖无法覆盖所有姓名、地址和自由文本。不同使用者请分开数据库。详情见[功能与数据边界](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/blob/master/docs/v2.md)和[安装、升级及回退](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/blob/master/RELEASE.md)。

本项目按 MIT 许可发布。基于 [hippo-proxy](https://github.com/Shoren-Syi/hippo-proxy)，[第三方组件和许可](https://github.com/Shoren-Syi/dsh-plugin-xujie-memory/tree/master/docs/notices)随包提供。
