import { createRouter, createWebHistory } from 'vue-router'
import { useGameStore } from '../stores/game'
import HomeView from '../views/HomeView.vue'
import LobbyView from '../views/LobbyView.vue'
import QuestionView from '../views/QuestionView.vue' // <-- 1. Importem QuestionView
import ResultsView from '../views/ResultsView.vue' // <-- 2. Importem ResultsView

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'home', component: HomeView },
    { path: '/lobby', name: 'lobby', component: LobbyView },
    { path: '/question', name: 'question', component: QuestionView }, 
    { path: '/results', name: 'results', component: ResultsView } 
  
  ]
})

// Si l'usuari recarrega (F5) enmig d'una partida, intentem recuperar
// la sessió abans de mostrar la vista. Si no és possible, tornem a inici.
router.beforeEach(async (to) => {
  if (to.name === 'home') return true

  const game = useGameStore()
  if (game.partida.estat_connexio) return true

  const restored = await game.restaurarSession()
  return restored ? true : { name: 'home' }
})

export default router