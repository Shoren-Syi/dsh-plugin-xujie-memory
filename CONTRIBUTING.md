# 开发与验证

使用 Node 22 或更新版和 Python 3.12 的独立虚拟环境。使用临时数据目录，避免开发过程接触日常记忆。

```sh
npm ci --ignore-scripts
python -m pip install -e .
npm test
npm run test:python
npm run check:pack
```

可选的本地模型测试需要安装编码器，设置 `XUJIE_MODEL_DIR` 指向含已校验模型和分词器的 bge 目录，然后运行 `npm run test:semantic`。大库测试会在临时目录创建记录并清理。请勿提交任何实际对话、模型文件、提示语料、私人调试材料或凭据。

Windows 离线归档使用 `scripts/build-windows-runtime.py --stage <独立构建目录> --output <输出目录>`。准备好 `pylibs` 的固定版本内核与依赖、`semantic/py312` 的推理依赖、`semantic/bge` 的模型文件。仅从干净环境构建。用独立暂存目录打包离线版，分别检查轻量包、离线包和 DSH 装载情况。
