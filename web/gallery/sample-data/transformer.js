import fixture from '../../../test/fixtures/experience-transformer/after.json' with { type: 'json' }
import { localizeArtifact } from './localize.js'

const englishCopy = {
  全部: 'All',
  编码: 'Encoder',
  交叉: 'Cross-attn',
  解码: 'Decoder',
  'NEXT TOKEN · 示例': 'NEXT TOKEN · SAMPLE',
  你: 'you',
  学习: 'learning',
  我: 'I',
  爱: 'like',
  'Transformer 编码器解码器架构及数据流': 'Transformer encoder–decoder architecture and data flow',
  'Encoder：Self-Attention 建立输入 Token 的联系，FFN 转换特征。':
    'Encoder: self-attention connects the input tokens. The feed-forward network transforms their features.',
  'Cross-Attention：Q 来自 Decoder，K、V 来自 Encoder 输出。':
    'Cross-attention: queries come from the decoder. Keys and values come from the encoder output.',
  'Decoder：Masked Self-Attention 只能访问当前与之前的 Token，再读取编码结果。':
    'Decoder: masked self-attention sees only the current and earlier tokens. Cross-attention then reads the encoder output.',
  '源序列自下而上编码；Decoder 读取 Encoder 输出并预测下一个 Token。':
    'Read the source sequence from bottom to top. The decoder uses the encoder output to predict the next token.',
  多头注意力拆分与合并: 'Splitting and combining attention heads',
  编码器和解码器参数比例: 'Share of parameters in the encoder and decoder',
  '示例概率为演示值。FFN = 4 × d_model；估算不含 embedding、词表投影、偏置及归一化。':
    'Probabilities are illustrative. The feed-forward width is 4 × d_model. Estimates exclude embeddings, vocabulary projection, biases and normalization.',
  'Encoder 层数': 'Number of encoder layers',
  'Decoder 层数': 'Number of decoder layers',
  每个注意力模块的头数: 'Attention heads per block',
  模型维度: 'Model dimension',
  当前信息流高亮: 'Highlighted information flow',
  '复刻 Intelligent UI：交互式 Encoder–Decoder 架构及多头注意力。':
    'Explore the Transformer encoder–decoder architecture and multi-head attention.',
  '探索原始 Transformer encoder-decoder 的组成、信息流以及层数、头数和模型维度变化。':
    'Explore how the Transformer works and compare different model configurations.',
  '对比配置对架构堆叠、头维度与参数量的影响，建立直观理解。':
    'See how layers, attention heads and model width affect the parameter count.',
  '标题、信息流切换与深色 SVG 架构图；下面直接调整层数与维度。':
    'An information flow selector and architecture diagram, followed by model controls.',
}

const chineseCopy = {
  'Transformer Architecture · Interactive Explorer': 'Transformer 架构 · 交互图解',
  '复刻 Intelligent UI：交互式 Encoder–Decoder 架构及多头注意力。':
    '交互探索 Transformer 的编码器、解码器以及多头注意力。',
  'Transformer Architecture': 'Transformer 架构',
  'NEXT TOKEN · 示例': '下一个词元 · 示例',
  ENCODER: '编码器',
  'Encoder output': '编码器输出',
  'Multi-Head': '多头',
  'Self-Attention': '自注意力',
  'Add & Norm': '残差连接与归一化',
  'Feed Forward': '前馈网络',
  'Input Embedding': '输入嵌入',
  Position: '位置信息',
  'SOURCE TOKENS': '输入词元',
  DECODER: '解码器',
  'Masked Multi-Head': '掩码多头',
  'Cross-Attention': '交叉注意力',
  Linear: '线性映射',
  Softmax: '概率分布',
  'Output Embedding': '输出嵌入',
  'SHIFTED TARGET TOKENS': '右移的目标词元',
  'Encoder：Self-Attention 建立输入 Token 的联系，FFN 转换特征。':
    '编码器：自注意力建立输入词元之间的联系，前馈网络转换特征。',
  'Cross-Attention：Q 来自 Decoder，K、V 来自 Encoder 输出。':
    '交叉注意力：查询 Q 来自解码器，键 K 和值 V 来自编码器输出。',
  'Decoder：Masked Self-Attention 只能访问当前与之前的 Token，再读取编码结果。':
    '解码器：掩码自注意力只访问当前及之前的词元，再通过交叉注意力读取编码结果。',
  '源序列自下而上编码；Decoder 读取 Encoder 输出并预测下一个 Token。':
    '从下往上读图。解码器根据编码器输出预测下一个词元。',
  'Model configuration': '模型配置',
  'Attention heads': '注意力头数',
  'Encoder layers': '编码器层数',
  'Decoder layers': '解码器层数',
  'Model dimension': '模型维度',
  'Multi-Head Attention': '多头注意力',
  'Input · ': '输入 · ',
  'Output · ': '输出 · ',
  ' dimensions': ' 维',
  'Concat + Projection': '拼接与投影',
  'Total layers': '总层数',
  'Head dimension': '单头维度',
  'ESTIMATED TRANSFORMER BLOCK PARAMETERS': 'Transformer 模块参数量估算',
  'Encoder ': '编码器 ',
  'Decoder ': '解码器 ',
  ' M': ' 百万',
  'Encoder 层数': '编码器层数',
  'Decoder 层数': '解码器层数',
  '示例概率为演示值。FFN = 4 × d_model；估算不含 embedding、词表投影、偏置及归一化。':
    '图中概率为演示值。前馈网络宽度为模型维度的 4 倍。参数量不含嵌入、词表投影、偏置和归一化。',
}

export function transformerExample(locale) {
  const messages = locale === 'zh-CN' ? chineseCopy : englishCopy
  return localizeArtifact(fixture, (text) =>
    Object.hasOwn(messages, text) ? messages[text] : text,
  )
}
