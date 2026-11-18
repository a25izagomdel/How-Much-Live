---
name: unity-ui-toolkit
description: Patrones del cliente Unity 6.3 LTS móvil vertical con UI Toolkit, adaptación visual Vue y red
---

# Unity 6.3 LTS + UI Toolkit — móvil vertical

Usa esta skill al modificar `Unity/My project/`. Lee `EXPLICACION_PROYECTO.md`, `docs/02-ux-ui.md`, `docs/03-arquitectura-i-protocol.md` y README de UI si existe. Verifica nombres y estructura reales antes de aplicar estos patrones.

## Requisito de diseño: móvil en portrait

El cliente Unity está destinado específicamente a móviles en orientación vertical. La app Vue es la referencia de identidad visual: inspecciona su implementación real cuando esté disponible y conserva paleta, tipografía, tarjetas, fondos, bordes, radios, iconos, estados y jerarquía. Adapta la composición al espacio móvil; no copies layouts desktop/horizontales ni reduzcas todo proporcionalmente.

- Construye cada pantalla en una columna vertical, con jerarquía y orden de lectura claros.
- Ajusta tamaños de botones, campos, textos, tarjetas, márgenes y espaciados para pantallas estrechas. Mantén objetivos táctiles cómodos (aprox. 44–48 puntos Unity como referencia, o mayores cuando proceda).
- Prefiere flexbox, porcentajes y contenedores adaptables frente a posiciones absolutas y tamaños rígidos. Configura `PanelSettings` y escala para distintas resoluciones/densidades.
- Respeta el área segura del dispositivo (notch, cámara, esquinas redondeadas, barras y gestos del sistema).
- Mantén visibles el contenido y las acciones esenciales. Si no cabe, reorganiza y simplifica; añade scroll vertical controlado solo cuando sea necesario. Evita scroll horizontal, elementos cortados o botones fuera de pantalla.
- Considera el teclado virtual y asegura que el campo activo y la acción para continuar sigan accesibles.
- Revisa Access, Lobby, Question y Results en más de una proporción portrait, incluidos estados de carga, error, espera y resultado.
- Verifica la orientación portrait en la configuración de plataforma adecuada. Propón cualquier cambio de Player Settings en el plan antes de aplicarlo.

## Estructura descrita por la documentación

La documentación describe cuatro pantallas (Access, Lobby, Question, Results), componentes UXML reutilizables, USS compartidos, controladores `Bind/Unbind/Render`, `ScreenManager`, `GameManager` y `GameState` como fuente única de verdad. Verifica nombres reales.

## Buenas prácticas

- Mantén referencias UXML y consultas `Q<T>("name")` sincronizadas con los assets.
- Desuscribe eventos en Unbind/OnDisable/OnDestroy; evita callbacks duplicados.
- No hagas lógica de red dentro de callbacks visuales; delega a manager/servicio.
- Usa `UnityWebRequest` async con timeout/cancelación y parseo JSON coherente.
- `NativeWebSocket`: despacha la cola en el hilo principal mediante `DispatchMessageQueue()` según versión/paquete.
- Reutiliza el protocolo común; token privado nunca en UI/logs.
- Usa `long` para BIGINT; SliderInt es int y necesita política explícita para rangos fuera de int.
- Verifica escena, UIDocument, PanelSettings, assets y versión Unity.
- No declares validado en Play ni compilado si no se ha abierto en Unity Hub/editor de versión compatible.

Primero inspección y plan; espera aprobación antes de realizar cambios. En el plan especifica qué pantallas, UXML, USS, PanelSettings y ajustes de plataforma se modificarían y cómo comprobarías el ajuste a móvil vertical.
