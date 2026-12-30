# Optional offline components

The standard package includes the adapter and its bundled YAML parser. The Windows x64 distribution also ships a local CPython 3.12 runtime archive, without the interpreter. Its third-party components retain their own terms.

- [hippo-proxy](https://github.com/Shoren-Syi/hippo-proxy) is distributed under MIT. The package license and dependency notices are included in their distribution metadata.
- [BGE small Chinese v1.5](https://huggingface.co/BAAI/bge-small-zh-v1.5) by the Beijing Academy of Artificial Intelligence is released under MIT. The tokenizer and quantized ONNX model are from the [Xenova conversion](https://huggingface.co/Xenova/bge-small-zh-v1.5/tree/75c43b069aac4d136ba6bc1122f995fedcfd2781). See the accompanying FlagEmbedding license. No model weights were trained or modified by this plugin.
- [Hugging Face Tokenizers](https://github.com/huggingface/tokenizers) is distributed under Apache 2.0. Only local encoding is used. See Tokenizers-LICENSE.
- See the individual license files in the packaged Python libraries for NumPy and its native components, ONNX Runtime, Protocol Buffers, FlatBuffers, packaging, FastAPI, Pydantic, PyYAML and other runtime dependencies. No model download or remote inference is required when using the offline distribution.
