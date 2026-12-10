import { HashRouter, Routes, Route } from 'react-router-dom'
import Home from './pages/Home'
import Vote from './pages/Vote'
import Upload from './pages/Upload'
import Admin from './pages/Admin'
import Ceremony from './pages/Ceremony'
import Live from './pages/Live'
import Info from './pages/Info'
import Faculty from './pages/Faculty'
import Plano from './pages/Plano'
import Projects, { Archive } from './pages/Projects'

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/vote" element={<Vote />} />
        <Route path="/upload" element={<Upload />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/docentes" element={<Faculty />} />
        <Route path="/ceremony" element={<Ceremony />} />
        <Route path="/en-vivo" element={<Live />} />
        <Route path="/info" element={<Info />} />
        <Route path="/espacios" element={<Plano />} />
        <Route path="/terminal" element={<Plano />} />
        <Route path="/plano" element={<Plano />} />
        <Route path="/projects" element={<Projects />} />
        <Route path="/archivo" element={<Archive />} />
        <Route path="/archivo/:edition" element={<Archive />} />
      </Routes>
    </HashRouter>
  )
}
