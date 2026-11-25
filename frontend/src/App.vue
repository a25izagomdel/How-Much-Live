<script setup>
import { RouterView } from 'vue-router'
import ToastContainer from './components/notifications/ToastContainer.vue'
</script>


<template>
  <v-app>
    <!-- Fondo espacial animado compartido en todas las pantallas -->
    <div class="game-background" aria-hidden="true">
      <div class="stars">
        <div class="star star--sm"></div>
        <div class="star star--md"></div>
        <div class="star star--sm"></div>
        <div class="star star--lg"></div>
        <div class="star star--sm"></div>
        <div class="star star--md"></div>
        <div class="star star--sm"></div>
        <div class="star star--lg"></div>
        <div class="star star--md"></div>
        <div class="star star--sm"></div>
        <div class="star star--md"></div>
        <div class="star star--sm"></div>
        <div class="star star--lg"></div>
        <div class="star star--sm"></div>
        <div class="star star--md"></div>
        <div class="star star--sm"></div>
      </div>

      <div class="falling-stars">
        <div class="falling-star falling-star--sm"></div>
        <div class="falling-star falling-star--md"></div>
        <div class="falling-star falling-star--lg"></div>
        <div class="falling-star falling-star--sm"></div>
        <div class="falling-star falling-star--md"></div>
        <div class="falling-star falling-star--lg"></div>
      </div>

      <div class="planet planet--one"></div>
      <div class="planet planet--two"></div>
      <div class="planet planet--three"></div>

      <div class="spaceship spaceship--two">
        <svg class="spaceship__svg" viewBox="0 0 80 40" fill="none" xmlns="http://www.w3.org/2000/svg">
          <ellipse cx="40" cy="28" rx="14" ry="3" fill="#c084fc" opacity="0.35" />
          <ellipse cx="40" cy="22" rx="26" ry="7.5" fill="#94a3b8" />
          <path d="M27 19 C30 11 50 11 53 19 Z" fill="#a78bfa" />
          <ellipse cx="38" cy="15.5" rx="5" ry="2" fill="#f3e8ff" opacity="0.75" />
          <circle cx="25" cy="22" r="1.8" fill="#fde047" />
          <circle cx="40" cy="23.5" r="1.8" fill="#fde047" />
          <circle cx="55" cy="22" r="1.8" fill="#fde047" />
        </svg>
      </div>
    </div>

    <!-- Capa de celebración: cohete inicial (una vez) y 2 personajes 2D durante la partida -->
    <div
      v-if="$route.name === 'question' || $route.name === 'results'"
      class="celebration-layer"
      aria-hidden="true"
    >
      <div class="rocket-launch">
        <div class="rocket">
          <svg class="rocket__svg" viewBox="0 0 96 48" fill="none" xmlns="http://www.w3.org/2000/svg">
            <ellipse cx="14" cy="24" rx="12" ry="6" fill="#fb923c" opacity="0.75" />
            <ellipse cx="18" cy="24" rx="8" ry="3.5" fill="#fde047" />
            <path d="M26 14 L16 5 L38 12 Z" fill="#f43f5e" />
            <path d="M26 34 L16 43 L38 36 Z" fill="#f43f5e" />
            <path d="M24 16 C34 11 56 10 74 17 C82 20 88 24 88 24 C88 24 82 28 74 31 C56 38 34 37 24 32 L28 24 Z" fill="#f8fafc" />
            <path d="M68 15 C78 18 88 24 88 24 C88 24 78 30 68 33 C71 27 71 21 68 15 Z" fill="#f43f5e" />
            <circle cx="52" cy="24" r="7" fill="#0ea5e9" stroke="#cbd5e1" stroke-width="2" />
            <circle cx="54" cy="22" r="2.2" fill="#e0f2fe" />
          </svg>
        </div>

        <div class="rocket-explosion">
          <div v-for="n in 16" :key="'rp-' + n" class="rocket-particle"></div>
          <div class="rocket-explosion__ring"></div>
          <div class="rocket-explosion__flash"></div>
        </div>
      </div>

      <div class="celebration-character celebration-character--left">
        <div class="character-figure">
          <img
            src="/characters/character-left.png"
            alt=""
            class="celebration-character__img"
          />
          <div class="character-glasses character-glasses--left">
            <div class="glasses-frame">
              <span class="glasses-lens glasses-lens--left"></span>
              <span class="glasses-lens glasses-lens--right"></span>
            </div>
          </div>
        </div>
      </div>

      <div class="celebration-character celebration-character--right">
        <div class="character-figure">
          <img
            src="/characters/character-right.png"
            alt=""
            class="celebration-character__img pale-skin"
          />
        </div>
      </div>

      <div class="celebration-character celebration-character--top">
        <div class="character-figure character-figure--hanging">
          <div class="space-web"></div>
          <img
            src="/characters/spider-hero.png"
            alt=""
            class="celebration-character__img celebration-character__img--top"
          />
        </div>
      </div>
    </div>

    <v-main>
      <RouterView />
    </v-main>

    <ToastContainer />
  </v-app>
</template>