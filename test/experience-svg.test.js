import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Renderer } from '@openuidev/react-lang'
import { library } from '@openuidev/intelligent-ui-library'
export const svgArrayProgram =
  'root = Col([Svg([Rect(0,0,10,10),@Each([20,40],"x",@Each([30,50],"y",Circle(x,y,2))),G([@Each([60,80],"x",Rect(x,10,5,5))],"translate(1 2)")],"0 0 100 100","One coordinate space")])'
export const svgArrayMarkup = () =>
  renderToStaticMarkup(
    React.createElement(Renderer, {
      response: svgArrayProgram,
      library,
      isStreaming: false,
      publishObservability: false,
    }),
  )
test('upstream Svg retains nested Each arrays and G children on one accessible canvas', () => {
  const html = svgArrayMarkup()
  assert.equal((html.match(/<svg\b/g) || []).length, 1)
  assert.equal((html.match(/<rect\b/g) || []).length, 3)
  assert.equal((html.match(/<circle\b/g) || []).length, 4)
  assert.equal((html.match(/<g\b/g) || []).length, 1)
  assert.match(html, /role="img" aria-label="One coordinate space"/)
  assert.match(html, /<g transform="translate\(1 2\)"><rect/)
  assert.ok(html.lastIndexOf('<circle') < html.indexOf('</svg>'))
  assert.ok(html.lastIndexOf('<rect') < html.indexOf('</svg>'))
})
