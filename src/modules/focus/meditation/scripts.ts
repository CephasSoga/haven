/*
 * What the meditations are made of: breathing patterns, and guided sessions as timed prompts (in English
 * and French), spoken by the device's voice and shown on screen.
 */

export type Lang = "en" | "fr";

/* ---------- Breathing ---------- */

export type BreathStep = "in" | "in2" | "hold" | "out" | "rest";

export type Pattern = {
  id: string;
  name: Record<Lang, string>;
  /** What it's good for */
  for: Record<Lang, string>;
  steps: [BreathStep, number][];
};

export const PATTERNS: Pattern[] = [
  {
    id: "box",
    name: { en: "Box breathing", fr: "Respiration carrée" },
    for: { en: "Steady and clear, before something demanding.", fr: "Stable et clair, avant un moment exigeant." },
    steps: [["in", 4], ["hold", 4], ["out", 4], ["rest", 4]],
  },
  {
    id: "478",
    name: { en: "4-7-8", fr: "4-7-8" },
    for: { en: "Slows everything down. Good before sleep.", fr: "Ralentit tout. Idéal avant de dormir." },
    steps: [["in", 4], ["hold", 7], ["out", 8]],
  },
  {
    id: "coherent",
    name: { en: "Coherent breathing", fr: "Cohérence cardiaque" },
    for: { en: "About six breaths a minute: calm and balanced.", fr: "Environ six respirations par minute : calme et équilibre." },
    steps: [["in", 5], ["out", 5]],
  },
  {
    id: "sigh",
    name: { en: "Physiological sigh", fr: "Soupir physiologique" },
    for: { en: "Two breaths in, one long breath out. The quickest way to calm down.", fr: "Deux inspirations, une longue expiration. Le moyen le plus rapide de se calmer." },
    steps: [["in", 2.5], ["in2", 1], ["out", 6], ["rest", 1.5]],
  },
  {
    id: "energise",
    name: { en: "Wake up", fr: "Réveil" },
    for: { en: "Brisker breathing when you feel flat.", fr: "Une respiration plus vive quand l'énergie manque." },
    steps: [["in", 3], ["out", 2]],
  },
];

export const STEP_WORDS: Record<BreathStep, Record<Lang, string>> = {
  in: { en: "Breathe in", fr: "Inspirez" },
  in2: { en: "A little more", fr: "Encore un peu" },
  hold: { en: "Hold", fr: "Retenez" },
  out: { en: "Breathe out", fr: "Expirez" },
  rest: { en: "Rest", fr: "Pause" },
};

/* ---------- Guided sessions ---------- */

export type Guided = {
  id: string;
  name: Record<Lang, string>;
  about: Record<Lang, string>;
  /** Seconds */
  length: number;
  /** [second, English, French] */
  steps: [number, string, string][];
};

export const GUIDED: Guided[] = [
  {
    id: "arrive",
    name: { en: "Arriving", fr: "Arriver" },
    about: { en: "Three minutes to land, between two things.", fr: "Trois minutes pour atterrir, entre deux choses." },
    length: 180,
    steps: [
      [2, "Find a comfortable position, and let your eyes close, or rest them on a point in front of you.", "Trouvez une position confortable, et fermez les yeux, ou posez le regard sur un point devant vous."],
      [16, "Notice where you are. The weight of your body. The surface beneath you.", "Remarquez où vous êtes. Le poids de votre corps. La surface qui vous porte."],
      [34, "Take one slow breath in through the nose… and let it go, slowly.", "Prenez une inspiration lente par le nez… et relâchez-la, lentement."],
      [52, "Let the breath find its own rhythm. Nothing to fix. Nothing to do.", "Laissez la respiration trouver son propre rythme. Rien à corriger. Rien à faire."],
      [80, "If your thoughts are still on what you were doing, that's fine. Notice them, and come back to the breath.", "Si vos pensées sont encore sur ce que vous faisiez, c'est normal. Remarquez-les, et revenez au souffle."],
      [115, "Feel the air at the tip of the nose: a little cooler as it comes in, a little warmer as it goes out.", "Sentez l'air au bord des narines : un peu plus frais à l'entrée, un peu plus chaud à la sortie."],
      [150, "Before you open your eyes, choose how you want to meet what comes next.", "Avant d'ouvrir les yeux, choisissez comment vous voulez aborder ce qui vient."],
      [172, "Gently, come back.", "Doucement, revenez."],
    ],
  },
  {
    id: "breath",
    name: { en: "Mindful breathing", fr: "Respiration consciente" },
    about: { en: "Five minutes with the breath as an anchor.", fr: "Cinq minutes avec le souffle comme ancre." },
    length: 300,
    steps: [
      [2, "Sit upright but at ease, as if a thread were gently lifting the top of your head.", "Asseyez-vous droit mais détendu, comme si un fil soulevait doucement le sommet de votre tête."],
      [18, "Close your eyes, and bring your attention to your breathing.", "Fermez les yeux, et portez votre attention sur votre respiration."],
      [36, "Choose one place where you feel it best: the nostrils, the chest, or the belly. Rest your attention there.", "Choisissez un endroit où vous la sentez le mieux : les narines, la poitrine ou le ventre. Posez-y votre attention."],
      [70, "Feel the whole breath in… and the whole breath out.", "Sentez toute l'inspiration… et toute l'expiration."],
      [110, "Your mind will wander. That is what minds do. Each time you notice, gently return. That return is the practice.", "L'esprit va vagabonder. C'est ce que fait l'esprit. Chaque fois que vous le remarquez, revenez doucement. Ce retour est la pratique."],
      [160, "If it helps, count each out-breath, from one to ten, then start again.", "Si cela aide, comptez chaque expiration, de un à dix, puis recommencez."],
      [215, "Notice the small pause at the end of each breath out, before the next one begins.", "Remarquez la petite pause à la fin de chaque expiration, avant que la suivante commence."],
      [265, "Let go of any effort, and simply rest with the breath.", "Lâchez tout effort, et reposez-vous simplement avec le souffle."],
      [290, "When you're ready, open your eyes.", "Quand vous êtes prêt, ouvrez les yeux."],
    ],
  },
  {
    id: "body",
    name: { en: "Body scan", fr: "Scan corporel" },
    about: { en: "Ten minutes of attention, from feet to head.", fr: "Dix minutes d'attention, des pieds à la tête." },
    length: 600,
    steps: [
      [2, "Lie down or sit comfortably. Let your arms rest, and your eyes close.", "Allongez-vous ou asseyez-vous confortablement. Laissez les bras reposer, et les yeux se fermer."],
      [20, "Take three deeper breaths, and let each breath out soften the body a little more.", "Prenez trois respirations plus profondes, et laissez chaque expiration relâcher un peu plus le corps."],
      [50, "Bring your attention to your feet. The toes, the soles, the heels. Notice whatever is there: warmth, pressure, tingling, or nothing at all.", "Portez votre attention sur vos pieds. Les orteils, la plante, les talons. Remarquez ce qui est là : chaleur, pression, picotements, ou rien du tout."],
      [100, "Move up to the ankles, the calves, the knees. No need to change anything. Just notice.", "Remontez vers les chevilles, les mollets, les genoux. Pas besoin de rien changer. Remarquez simplement."],
      [150, "Now the thighs, and the hips. Feel the weight of the body held by what you're resting on.", "Maintenant les cuisses, et les hanches. Sentez le poids du corps porté par ce sur quoi vous reposez."],
      [200, "The lower back. The belly, rising and falling with each breath.", "Le bas du dos. Le ventre, qui se soulève et redescend à chaque respiration."],
      [250, "The chest and the upper back. The shoulders: let them drop away from the ears.", "La poitrine et le haut du dos. Les épaules : laissez-les descendre, loin des oreilles."],
      [305, "Down the arms, to the elbows, the wrists, the hands, each finger.", "Le long des bras, jusqu'aux coudes, aux poignets, aux mains, à chaque doigt."],
      [360, "The neck and the throat. The jaw: let the teeth part slightly. The tongue resting.", "La nuque et la gorge. La mâchoire : laissez les dents se desserrer. La langue au repos."],
      [410, "The face: the cheeks, the eyes, the forehead. Let them be soft.", "Le visage : les joues, les yeux, le front. Laissez-les se détendre."],
      [460, "The top of the head. And now the whole body at once, breathing.", "Le sommet de la tête. Et maintenant le corps tout entier, en même temps, qui respire."],
      [530, "Rest here, feeling the body as one living whole.", "Restez ici, en sentant le corps comme un tout vivant."],
      [580, "Slowly move your fingers and toes, and when you're ready, open your eyes.", "Bougez lentement les doigts et les orteils, et quand vous êtes prêt, ouvrez les yeux."],
    ],
  },
  {
    id: "kindness",
    name: { en: "Loving-kindness", fr: "Bienveillance" },
    about: { en: "Eight minutes of warmth: for yourself, then others.", fr: "Huit minutes de chaleur : pour soi, puis pour les autres." },
    length: 480,
    steps: [
      [2, "Sit comfortably, and let your breath settle.", "Asseyez-vous confortablement, et laissez le souffle s'apaiser."],
      [22, "Bring to mind someone who makes you smile easily. See their face. Notice the warmth that comes.", "Pensez à quelqu'un qui vous fait sourire facilement. Voyez son visage. Remarquez la chaleur qui vient."],
      [60, "Silently wish them well: May you be happy. May you be healthy. May you be at ease.", "Souhaitez-lui du bien, en silence : Que tu sois heureux. Que tu sois en bonne santé. Que tu sois en paix."],
      [110, "Now turn the same warmth toward yourself. May I be happy. May I be healthy. May I be at ease.", "Tournez maintenant cette même chaleur vers vous. Que je sois heureux. Que je sois en bonne santé. Que je sois en paix."],
      [170, "If it feels awkward, that's alright. Just offer the words, and let them land however they land.", "Si cela semble étrange, ce n'est pas grave. Offrez simplement les mots, et laissez-les arriver comme ils arrivent."],
      [215, "Think of someone you barely know: a neighbour, someone you passed today. They, too, want to be happy. May you be happy.", "Pensez à quelqu'un que vous connaissez à peine : un voisin, quelqu'un croisé aujourd'hui. Lui aussi veut être heureux. Que tu sois heureux."],
      [280, "If you can, think of someone difficult. Just a little. They also suffer, and want to be free of it. May you be at ease.", "Si vous le pouvez, pensez à une personne difficile. Juste un peu. Elle aussi souffre, et voudrait en être libérée. Que tu sois en paix."],
      [350, "Now let the wish spread to everyone, everywhere. May all beings be happy. May all beings be at ease.", "Laissez maintenant ce souhait s'étendre à tous, partout. Que tous les êtres soient heureux. Que tous les êtres soient en paix."],
      [430, "Rest in this feeling for a few breaths.", "Restez dans ce sentiment pendant quelques respirations."],
      [465, "Gently open your eyes.", "Ouvrez doucement les yeux."],
    ],
  },
  {
    id: "stress",
    name: { en: "Letting go of stress", fr: "Relâcher le stress" },
    about: { en: "Six minutes to come down from a hard moment.", fr: "Six minutes pour redescendre après un moment difficile." },
    length: 360,
    steps: [
      [2, "Stop for a moment. You've done enough for now. Let your eyes close.", "Arrêtez-vous un instant. Vous en avez assez fait pour l'instant. Laissez les yeux se fermer."],
      [18, "Breathe in for four… and out for six. A longer breath out tells the body it is safe.", "Inspirez sur quatre temps… et expirez sur six. Une expiration plus longue dit au corps qu'il est en sécurité."],
      [55, "Again: in for four… out for six. Let the shoulders fall a little with each breath out.", "Encore : inspirez sur quatre… expirez sur six. Laissez les épaules descendre un peu à chaque expiration."],
      [95, "Notice where the stress sits in your body: the jaw, the chest, the stomach. Breathe toward that place.", "Remarquez où le stress se loge dans votre corps : la mâchoire, la poitrine, le ventre. Respirez vers cet endroit."],
      [140, "You don't have to make it go away. Let it be there, and give it room.", "Vous n'avez pas à le faire disparaître. Laissez-le être là, et donnez-lui de l'espace."],
      [190, "Name what you're feeling, quietly, in one word. Naming a feeling softens it.", "Nommez ce que vous ressentez, doucement, en un mot. Nommer un sentiment l'adoucit."],
      [240, "Remember: this moment is all you have to handle. Not the whole day. Just this breath.", "Rappelez-vous : ce moment est tout ce que vous avez à gérer. Pas toute la journée. Juste cette respiration."],
      [295, "Take one last long breath out, and decide on the next small step.", "Prenez une dernière longue expiration, et choisissez la prochaine petite étape."],
      [340, "Open your eyes when you're ready.", "Ouvrez les yeux quand vous êtes prêt."],
    ],
  },
  {
    id: "sleep",
    name: { en: "Before sleep", fr: "Avant de dormir" },
    about: { en: "Ten slow minutes to put the day down.", fr: "Dix minutes lentes pour déposer la journée." },
    length: 600,
    steps: [
      [3, "Lie down, and let your whole body be heavy. The day is over. There is nothing left to do.", "Allongez-vous, et laissez tout votre corps devenir lourd. La journée est finie. Il n'y a plus rien à faire."],
      [30, "Breathe in slowly… and breathe out even more slowly.", "Inspirez lentement… et expirez encore plus lentement."],
      [70, "Let the day pass through your mind like a film, without stopping on anything. Moments come, and go.", "Laissez la journée défiler comme un film, sans vous arrêter sur rien. Les moments viennent, et s'en vont."],
      [130, "If something is still bothering you, picture setting it down on a table beside you. You can pick it up tomorrow.", "Si quelque chose vous préoccupe encore, imaginez le poser sur une table à côté de vous. Vous pourrez le reprendre demain."],
      [195, "Think of one good thing from today, however small. Stay with it a moment.", "Pensez à une bonne chose de la journée, même petite. Restez un moment avec elle."],
      [260, "Now feel your feet growing heavy and warm… your legs… your hips sinking into the bed.", "Sentez maintenant vos pieds devenir lourds et chauds… vos jambes… vos hanches qui s'enfoncent dans le lit."],
      [330, "Your back, your arms, your hands, heavy and warm.", "Votre dos, vos bras, vos mains, lourds et chauds."],
      [395, "Your face softens. Your breath slows on its own.", "Votre visage se détend. Votre souffle ralentit de lui-même."],
      [470, "There is nothing to hold on to. Let yourself drift.", "Il n'y a rien à retenir. Laissez-vous dériver."],
      [560, "Sleep well.", "Bonne nuit."],
    ],
  },
];
