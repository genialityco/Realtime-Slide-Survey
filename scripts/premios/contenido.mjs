// Texts of the «Premios Geniality 2026»: one entry per category.
// Each category: an intro slide (titulo, premio, para), one poll per question in «preguntas»,
// and a winner slide (kicker, revelado, descripcion) with whoever adds up the most votes across those polls.

/** Shown on its own slide right after the cover. */
export const REGLA_DE_ORO =
  'Votamos por comportamientos que hayamos visto durante el año, no por amistad, cercanía o popularidad. ¡Y no vale votarse a uno mismo!';

export const CATEGORIAS = [
  {
    titulo: '🤝 1. El pegamento de la tripulación',
    premio: 'Premio a la persona más colaborativa.',
    para: 'Para quien no trabaja en modo «eso no me corresponde», sino que siempre encuentra cómo ayudar a que el equipo avance.',
    preguntas: [
      '¿Quién aparece cuando alguien necesita una mano, incluso si la tarea no está en su lista de pendientes?',
      '¿Quién conecta mejor con las diferentes áreas y logra que trabajar juntos sea más fácil?',
      '¿Quién tiene el superpoder de convertir un «yo te ayudo» en una solución real?',
    ],
    kicker: 'Ganador/a revelado/a',
    revelado: 'El pegamento de la tripulación',
    descripcion: 'Premio a la persona más colaborativa: no trabaja en modo «eso no me corresponde», sino que siempre encuentra cómo ayudar a que el equipo avance.',
  },
  {
    titulo: '🚒 2. El bombero oficial de Geniality',
    premio: 'Premio a quien resuelve dificultades.',
    para: 'Para esa persona que, cuando todo parece complicarse, no entra en pánico: busca cómo solucionarlo.',
    preguntas: [
      '¿A quién llamarías si algo falla cinco minutos antes de entregar un proyecto?',
      '¿Quién encuentra soluciones incluso cuando el problema parece no tener solución?',
      '¿Quién tiene más probabilidades de decir «tranquilos, yo miro cómo lo resolvemos» y efectivamente resolverlo?',
    ],
    kicker: 'Ganador/a revelado/a',
    revelado: 'El bombero oficial de Geniality',
    descripcion: 'Premio a quien resuelve dificultades: cuando todo parece complicarse, no entra en pánico, busca cómo solucionarlo.',
  },
  {
    titulo: '🚀 3. El motor de la nave',
    premio: 'Premio a la persona más dinámica.',
    para: 'Para quien siempre está en movimiento, propone, activa, se anticipa y le pone energía a las cosas.',
    preguntas: [
      '¿Quién tiene más energía para pasar de una idea a la acción?',
      '¿Quién suele impulsar al equipo cuando las cosas están quietas o se están demorando?',
      '¿Quién parece tener más de 24 horas en su día porque siempre está haciendo algo?',
    ],
    kicker: 'Ganador/a revelado/a',
    revelado: 'El motor de la nave',
    descripcion: 'Premio a la persona más dinámica: siempre está en movimiento, propone, activa, se anticipa y le pone energía a las cosas.',
  },
  {
    titulo: '📡 4. La antena oficial de Geniality',
    premio: 'Premio a la persona más comunicativa.',
    para: 'Para quien mantiene conectada a la tripulación, comparte información y sabe cuándo y cómo hablar con los demás.',
    preguntas: [
      '¿Quién suele mantener al equipo enterado de lo que está pasando, sin que haya que perseguirlo por información?',
      '¿Quién tiene mayor facilidad para acercarse a los demás, conversar y generar confianza?',
      '¿Quién logra que un mensaje llegue claro, a tiempo y sin necesidad de veinte aclaraciones?',
    ],
    kicker: 'Ganador/a revelado/a',
    revelado: 'La antena oficial de Geniality',
    descripcion: 'Premio a la persona más comunicativa: mantiene conectada a la tripulación, comparte información y sabe cuándo y cómo hablar con los demás.',
  },
  {
    titulo: '🛰️ 5. El radar de confianza',
    premio: 'Premio a la persona más confiable.',
    para: 'Para quien transmite tranquilidad porque sabes que, si asume algo, hará lo posible por sacarlo adelante.',
    preguntas: [
      '¿A quién le entregarías una tarea importante con la tranquilidad de que no se va a quedar en el olvido?',
      '¿Quién suele estar pendiente de los detalles y anticiparse a lo que puede hacer falta?',
      '¿Quién demuestra con sus acciones que se puede contar con él o ella, incluso en los días más caóticos?',
    ],
    kicker: 'Ganador/a revelado/a',
    revelado: 'El radar de confianza',
    descripcion: 'Premio a la persona más confiable: transmite tranquilidad porque sabes que, si asume algo, hará lo posible por sacarlo adelante.',
  },
];
