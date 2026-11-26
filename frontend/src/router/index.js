import { createRouter, createWebHistory } from 'vue-router'
import { useGameStore } from '../stores/game'
import { useIdeaPartyStore } from '../stores/ideaParty'
import HomeView from '../views/HomeView.vue'
import LobbyView from '../views/LobbyView.vue'
import QuestionView from '../views/QuestionView.vue' // <-- 1. Importem QuestionView
import ResultsView from '../views/ResultsView.vue' // <-- 2. Importem ResultsView
import IdeaPartyLobbyView from '../views/idea-party/IdeaPartyLobbyView.vue'
import IdeaPartyBoardView from '../views/idea-party/IdeaPartyBoardView.vue'
import IdeaPartyResultsView from '../views/idea-party/IdeaPartyResultsView.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'home', component: HomeView },
    { path: '/lobby', name: 'lobby', component: LobbyView },
    { path: '/question', name: 'question', component: QuestionView },
    { path: '/results', name: 'results', component: ResultsView },
    { path: '/idea-party/lobby', name: 'idea-party-lobby', component: IdeaPartyLobbyView },
    { path: '/idea-party/board', name: 'idea-party-board', component: IdeaPartyBoardView },
    { path: '/idea-party/results', name: 'idea-party-results', component: IdeaPartyResultsView },
    { path: '/:pathMatch(.*)*', redirect: '/' }
  ]
})

// Si l'usuari recarrega (F5) enmig d'una partida, intentem recuperar
// la sessió abans de mostrar la vista. Cada servei té el seu propi store i
// la seva pròpia sessió: les rutes /idea-party/* no toquen el joc clàssic.
router.beforeEach(async (to) => {
  if (to.name === 'home') return true

  if (to.path.startsWith('/idea-party/')) {
    const ideaParty = useIdeaPartyStore()
    if (!ideaParty.connectat) {
      const restored = await ideaParty.restaurarSession()
      if (!restored) return { name: 'home' }
    }

    const desti = ideaParty.rutaActual
    return to.path === desti ? true : desti
  }

  const game = useGameStore()

  if (!game.partida.estat_connexio) {
    const restored = await game.restaurarSession()
    if (!restored) return { name: 'home' }
  }

  const desti = game.rutaActual
  return to.path === desti ? true : desti
})

export default router
