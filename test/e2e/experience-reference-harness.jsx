import React from 'react'
import { createRoot } from 'react-dom/client'
import { ExperienceDocument } from '../../web/experience.jsx'
import { referenceFixtures } from '../../docs/examples/experience-reference-fixtures.js'
import '../../web/style.css'
const name = new URLSearchParams(location.search).get('case') || 'household'
const fixture = referenceFixtures.find((f) => f.id === name)
window.fixture = fixture
createRoot(document.getElementById('root')).render(
  <ExperienceDocument
    artifact={fixture.artifact}
    preview
    onStateChange={(state) => {
      window.currentState = state
    }}
  />,
)
