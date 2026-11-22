---
name: git-safety
description: Protección de cambios de usuario y operaciones Git seguras
---

# Seguridad Git y preservación del trabajo

Usa antes de cualquier tarea que implique modificar archivos o ramas.

## Antes de actuar
Ejecuta solo inspección: `git status --short --branch`, `git diff --stat`, `git diff`, `git log -5 --oneline`, `git branch --show-current`. Detecta cambios staged, unstaged y untracked. No asumas que los cambios pertenecen al agente.

## Prohibido sin autorización explícita y específica
`commit`, `push`, `merge`, `rebase`, `reset`, `clean`, `cherry-pick`, `checkout`/`switch` que descarte cambios, `restore`, `stash pop`, force push, tags, releases y borrar ramas. No cambies de rama sin permiso cuando pueda afectar trabajo existente.

No sobrescribas archivos modificados por el usuario. Si el plan requiere hacerlo, explica el conflicto y pide autorización. No ocultes ni elimines archivos untracked. Revisa diff final y enumera archivos tocados.

## Aprobación supervisada
Presenta el plan y espera aprobación antes de escribir. La aprobación cubre solo el alcance descrito. Cualquier operación Git destructiva requiere aprobación separada. Nunca hagas commit automático al terminar.