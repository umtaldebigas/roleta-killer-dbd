import { createRoot } from 'react-dom/client'
import { App } from './App'
import '@fontsource-variable/inter'
import '@fontsource/barlow-condensed/latin-700.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import '@fontsource/barlow-condensed/latin-800.css'
import '@fontsource/ibm-plex-mono/latin-700.css'
import './styles.css'

createRoot(document.getElementById('root')!).render(<App />)
