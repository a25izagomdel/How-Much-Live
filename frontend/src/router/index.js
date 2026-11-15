import { createRouter, createWebHistory } from 'vue-router'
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

export default router