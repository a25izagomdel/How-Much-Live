<script setup>
import { RouterView } from 'vue-router'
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

      <div class="spaceship spaceship--one">
        <svg class="spaceship__svg" viewBox="0 0 80 40" fill="none" xmlns="http://www.w3.org/2000/svg">
          <ellipse cx="10" cy="20" rx="8" ry="3.5" fill="#7dd3fc" opacity="0.55" />
          <path d="M16 14 L34 10 L58 15 C68 17 72 20 72 20 C72 20 68 23 58 25 L34 30 L16 26 L20 20 Z" fill="#cbd5e1" />
          <path d="M22 14 L14 7 L28 12 Z" fill="#64748b" />
          <path d="M22 26 L14 33 L28 28 Z" fill="#64748b" />
          <ellipse cx="47" cy="20" rx="9" ry="4.5" fill="#38bdf8" />
          <ellipse cx="49" cy="18.8" rx="4.5" ry="1.8" fill="#e0f2fe" opacity="0.8" />
        </svg>
      </div>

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

    <v-main>
      <RouterView />
    </v-main>
  </v-app>
</template>