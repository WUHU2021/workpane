import { quoteComparisonArtifact } from '../../src/experience/author-patterns.js'
import transformer from '../../test/fixtures/experience-transformer/after.json'

export const galleryExamples = [
  {
    id: 'transformer',
    title: 'gallery.transformer',
    instruction: 'gallery.transformer-instruction',
    artifact: () => transformer,
  },
  {
    id: 'quote-comparison',
    title: 'gallery.quotes',
    instruction: 'gallery.quotes-instruction',
    artifact: quoteComparisonArtifact,
  },
]
