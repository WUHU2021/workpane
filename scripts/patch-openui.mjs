import { readFileSync, writeFileSync } from 'node:fs'
const base = new URL('../node_modules/@openuidev/lang-core/', import.meta.url)
const pkg = JSON.parse(readFileSync(new URL('package.json', base)))
if (pkg.version !== '1.2.1') {
  throw new Error('OpenUI patch requires lang-core 1.2.1')
}
const before = 'context.extraScope?.[node.n] ?? context.getState(node.n)'
const after =
  'context.extraScope && Object.hasOwn(context.extraScope, node.n) ? context.extraScope[node.n] : context.getState(node.n)'
for (const ext of ['mjs', 'cjs']) {
  const path = new URL(`dist/index.${ext}`, base)
  const source = readFileSync(path, 'utf8')
  if (source.includes(after)) {
    continue
  }
  if (source.split(before).length !== 2) {
    throw new Error('Unexpected OpenUI evaluator; patch refused')
  }
  writeFileSync(path, source.replace(before, after))
}

// Each returns arrays. Classify their flattened children inside the existing SVG
// provider; otherwise the library moves those arrays into its outside-SVG tail,
// and each shape falls back to a separate 160px Standalone canvas.
const svgBase = new URL('../node_modules/@openuidev/intelligent-ui-library/', import.meta.url)
if (JSON.parse(readFileSync(new URL('package.json', svgBase))).version !== '0.0.4') {
  throw new Error('SVG array patch requires intelligent-ui-library 0.0.4')
}
const svgBefore = 'const nodes = Array.isArray(props.children) ? props.children : [];'
const svgAfter = 'const nodes = Array.isArray(props.children) ? props.children.flat(Infinity) : [];'
for (const ext of ['mjs', 'cjs']) {
  const path = new URL(`dist/lib/Svg/Svg.${ext}`, svgBase)
  const source = readFileSync(path, 'utf8')
  if (source.includes(svgAfter)) {
    continue
  }
  if (source.split(svgBefore).length !== 2) {
    throw new Error('Unexpected OpenUI SVG component; patch refused')
  }
  writeFileSync(path, source.replace(svgBefore, svgAfter))
}
