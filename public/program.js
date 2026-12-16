// Contenu d'entraînement : tout est ici, en données, pour pouvoir le changer sans toucher au reste.
// img : identifiant dans free-exercise-db (domaine public), images dans /img/ex/<id>/0.jpg et 1.jpg.

export const EXERCISES = {
  squat_gobelet: { name: 'Squat gobelet', muscles: 'Cuisses, fessiers', img: 'Goblet_Squat', type: 'reps', step: 2,
    cue: 'Haltère contre la poitrine, pieds largeur d’épaules. Descends en 3 secondes, genoux dans l’axe des pieds, talons au sol, dos droit.',
    alt: ['presse', 'squat_elastique', 'step_up'] },
  dev_halteres: { name: 'Développé couché haltères', muscles: 'Pectoraux, épaules, triceps', img: 'Dumbbell_Bench_Press', type: 'reps', step: 1,
    cue: 'Omoplates serrées contre le banc. Descends les haltères jusqu’au niveau de la poitrine, coudes à 45°, pousse sans verrouiller.',
    alt: ['dev_machine', 'pompes_inclinees', 'pompes'] },
  tirage_vertical: { name: 'Tirage vertical', muscles: 'Dos, biceps', img: 'Wide-Grip_Lat_Pulldown', type: 'reps', step: 2.5,
    cue: 'Buste légèrement incliné, tire la barre vers le haut de la poitrine en abaissant les épaules. Remonte lentement.',
    alt: ['tirage_horizontal', 'rowing_haltere', 'rowing_elastique'] },
  sdt_roumain: { name: 'Soulevé de terre roumain haltères', muscles: 'Arrière des cuisses, fessiers, bas du dos', img: 'Romanian_Deadlift', type: 'reps', step: 2,
    cue: 'Genoux légèrement fléchis, pousse les fesses en arrière, haltères le long des cuisses, dos plat. Remonte en serrant les fessiers.',
    alt: ['leg_curl', 'pont_fessier', 'pont_une_jambe'] },
  planche: { name: 'Planche', muscles: 'Gainage', img: 'Plank', type: 'time', step: 5,
    cue: 'Avant-bras au sol, corps aligné des épaules aux talons. Serre abdos et fessiers, respire normalement.',
    alt: ['dead_bug', 'gainage_lateral'] },
  rameur: { name: 'Rameur', muscles: 'Cardio, tout le corps', img: 'Rowing_Stationary', type: 'cardio', step: 1,
    cue: 'Jambes, puis buste, puis bras ; retour dans l’ordre inverse. Rythme où tu peux encore parler.',
    alt: ['marche_rapide'] },
  presse: { name: 'Presse à cuisses', muscles: 'Cuisses, fessiers', img: 'Leg_Press', type: 'reps', step: 5,
    cue: 'Pieds largeur d’épaules au milieu du plateau. Descends sans décoller le bas du dos, ne verrouille pas les genoux.',
    alt: ['squat_gobelet', 'squat_elastique'] },
  dev_machine: { name: 'Développé machine', muscles: 'Pectoraux, triceps', img: 'Machine_Bench_Press', type: 'reps', step: 2.5,
    cue: 'Poignées au niveau de la poitrine, dos contre le dossier. Pousse en expirant, reviens lentement.',
    alt: ['dev_halteres', 'pompes_inclinees'] },
  tirage_horizontal: { name: 'Tirage horizontal à la poulie', muscles: 'Dos, biceps', img: 'Seated_Cable_Rows', type: 'reps', step: 2.5,
    cue: 'Dos droit, tire la poignée vers le nombril en serrant les omoplates. Ne balance pas le buste.',
    alt: ['rowing_haltere', 'tirage_vertical', 'rowing_elastique'] },
  leg_curl: { name: 'Leg curl allongé', muscles: 'Arrière des cuisses', img: 'Lying_Leg_Curls', type: 'reps', step: 2.5,
    cue: 'Hanches plaquées sur le banc. Ramène les talons vers les fesses, redescends en 3 secondes.',
    alt: ['sdt_roumain', 'pont_une_jambe'] },
  rowing_haltere: { name: 'Rowing haltère un bras', muscles: 'Dos, biceps', img: 'One-Arm_Dumbbell_Row', type: 'reps', step: 2, perSide: true,
    cue: 'Main et genou sur le banc, dos plat. Tire l’haltère vers la hanche, coude près du corps.',
    alt: ['tirage_horizontal', 'rowing_elastique'] },
  dev_epaules: { name: 'Développé épaules haltères assis', muscles: 'Épaules, triceps', img: 'Seated_Dumbbell_Press', type: 'reps', step: 1,
    cue: 'Dos contre le dossier, pousse les haltères au-dessus de la tête sans cambrer. Arrête si l’épaule fait mal.',
    alt: ['pompes_inclinees', 'face_pull'] },
  fente_arriere: { name: 'Fente arrière haltères', muscles: 'Cuisses, fessiers, équilibre', img: 'Dumbbell_Rear_Lunge', type: 'reps', step: 2, perSide: true,
    cue: 'Grand pas en arrière, descends le genou arrière vers le sol. Genou avant au-dessus de la cheville. Commence sans charge.',
    alt: ['step_up', 'split_squat'] },
  face_pull: { name: 'Face pull', muscles: 'Arrière des épaules, haut du dos', img: 'Face_Pull', type: 'reps', step: 2.5,
    cue: 'Corde à hauteur des yeux. Tire vers le visage en écartant les mains, coudes hauts. Bon pour la santé des épaules.',
    alt: ['band_pull_apart'] },
  gainage_lateral: { name: 'Gainage latéral', muscles: 'Abdominaux obliques', img: 'Side_Bridge', type: 'time', step: 5, perSide: true,
    cue: 'Sur un avant-bras, corps aligné. Hanches hautes, ne t’affaisse pas.',
    alt: ['planche', 'dead_bug'] },
  step_up: { name: 'Montée sur banc', muscles: 'Cuisses, fessiers, équilibre', img: 'Dumbbell_Step_Ups', type: 'reps', step: 2, perSide: true,
    cue: 'Pied entier sur le banc, pousse avec la jambe du dessus, pas avec celle du sol. Contrôle la descente.',
    alt: ['fente_arriere', 'squat_gobelet'] },
  hip_thrust: { name: 'Hip thrust', muscles: 'Fessiers', img: 'Barbell_Hip_Thrust', type: 'reps', step: 5,
    cue: 'Haut du dos sur le banc, charge sur les hanches. Monte en serrant les fessiers, menton rentré.',
    alt: ['pont_fessier', 'pont_une_jambe'] },
  dead_bug: { name: 'Dead bug', muscles: 'Gainage', img: 'Dead_Bug', type: 'reps', step: 1,
    cue: 'Sur le dos, bas du dos collé au sol. Étends un bras et la jambe opposée, lentement, sans décoller le dos.',
    alt: ['planche'] },
  squat_elastique: { name: 'Squat élastique', muscles: 'Cuisses, fessiers', img: 'Bodyweight_Squat', type: 'reps', step: 1,
    cue: 'Élastique sous les pieds, mains aux épaules. Descends en contrôlant, remonte en poussant dans les talons.',
    alt: ['squat_gobelet'] },
  pompes: { name: 'Pompes', muscles: 'Pectoraux, triceps', img: 'Pushups', type: 'reps', step: 1,
    cue: 'Mains sous les épaules, corps gainé. Si c’est trop dur ou si l’épaule gêne, passe aux pompes inclinées.',
    alt: ['pompes_inclinees'] },
  pompes_inclinees: { name: 'Pompes inclinées', muscles: 'Pectoraux, triceps', img: 'Incline_Push-Up', type: 'reps', step: 1,
    cue: 'Mains sur un banc ou une table. Plus le support est haut, plus c’est facile.',
    alt: ['pompes'] },
  rowing_elastique: { name: 'Rowing élastique', muscles: 'Dos, biceps', img: 'Bent_Over_Two-Dumbbell_Row', type: 'reps', step: 1,
    cue: 'Élastique accroché devant toi. Tire vers le ventre en serrant les omoplates.',
    alt: ['rowing_haltere'] },
  pont_fessier: { name: 'Pont fessier', muscles: 'Fessiers, arrière des cuisses', img: 'Butt_Lift_Bridge', type: 'reps', step: 1,
    cue: 'Sur le dos, pieds au sol. Monte les hanches en serrant les fessiers, tiens 1 seconde.',
    alt: ['pont_une_jambe', 'hip_thrust'] },
  pont_une_jambe: { name: 'Pont fessier une jambe', muscles: 'Fessiers', img: 'Single_Leg_Glute_Bridge', type: 'reps', step: 1, perSide: true,
    cue: 'Comme le pont fessier, une jambe tendue en l’air. Bassin bien horizontal.',
    alt: ['pont_fessier'] },
  band_pull_apart: { name: 'Écartés élastique', muscles: 'Arrière des épaules', img: 'Band_Pull_Apart', type: 'reps', step: 1,
    cue: 'Bras tendus devant toi, écarte l’élastique jusqu’à la poitrine en serrant les omoplates.',
    alt: ['face_pull'] },
  split_squat: { name: 'Fente statique', muscles: 'Cuisses, fessiers', img: 'Split_Squats', type: 'reps', step: 1, perSide: true,
    cue: 'Un pied devant, un derrière, descends à la verticale. Tiens-toi à un support au début.',
    alt: ['fente_arriere'] },
  marche_rapide: { name: 'Marche rapide', muscles: 'Cardio', img: null, type: 'cardio', step: 1,
    cue: 'Tapis incliné ou dehors, rythme soutenu où tu peux encore parler.', alt: ['rameur'] },
};

// Échauffement affiché avant la première série.
export const WARMUP = {
  top: ['5 min de rameur ou vélo, tranquille', '10 cercles de bras dans chaque sens', '10 cercles de hanches', '10 squats sans charge', '1 série légère du premier exercice'],
  calme: ['5 min de marche rapide ou vélo', '10 cercles de bras', '10 squats sans charge'],
  flemme: ['1 min de marche sur place', '10 cercles de bras', '10 squats sans charge'],
};

// e = exercice, s = séries, r = répétitions (reps) ou secondes (time) ou minutes (cardio).
export const SESSIONS = {
  A: {
    name: 'Séance A',
    top: [{ e: 'squat_gobelet', s: 3, r: 10 }, { e: 'dev_halteres', s: 3, r: 10 }, { e: 'tirage_vertical', s: 3, r: 10 }, { e: 'sdt_roumain', s: 3, r: 10 }, { e: 'planche', s: 3, r: 30 }, { e: 'rameur', s: 1, r: 8 }],
    calme: [{ e: 'presse', s: 2, r: 12 }, { e: 'dev_machine', s: 2, r: 12 }, { e: 'tirage_horizontal', s: 2, r: 12 }, { e: 'leg_curl', s: 2, r: 12 }, { e: 'planche', s: 2, r: 30 }],
    flemme: [{ e: 'squat_elastique', s: 2, r: 15 }, { e: 'pompes_inclinees', s: 2, r: 10 }, { e: 'rowing_elastique', s: 2, r: 15 }, { e: 'pont_fessier', s: 2, r: 15 }, { e: 'planche', s: 1, r: 45 }],
  },
  B: {
    name: 'Séance B',
    top: [{ e: 'presse', s: 3, r: 10 }, { e: 'rowing_haltere', s: 3, r: 10 }, { e: 'dev_epaules', s: 3, r: 10 }, { e: 'fente_arriere', s: 3, r: 8 }, { e: 'face_pull', s: 3, r: 12 }, { e: 'gainage_lateral', s: 2, r: 20 }],
    calme: [{ e: 'presse', s: 2, r: 12 }, { e: 'tirage_vertical', s: 2, r: 12 }, { e: 'face_pull', s: 2, r: 12 }, { e: 'step_up', s: 2, r: 8 }, { e: 'gainage_lateral', s: 2, r: 20 }],
    flemme: [{ e: 'split_squat', s: 2, r: 8 }, { e: 'rowing_elastique', s: 2, r: 15 }, { e: 'band_pull_apart', s: 2, r: 15 }, { e: 'pont_une_jambe', s: 2, r: 10 }, { e: 'dead_bug', s: 2, r: 8 }],
  },
  C: {
    name: 'Séance C',
    top: [{ e: 'step_up', s: 3, r: 8 }, { e: 'hip_thrust', s: 3, r: 10 }, { e: 'tirage_horizontal', s: 3, r: 10 }, { e: 'dev_machine', s: 3, r: 10 }, { e: 'leg_curl', s: 3, r: 12 }, { e: 'dead_bug', s: 2, r: 8 }, { e: 'rameur', s: 1, r: 10 }],
    calme: [{ e: 'presse', s: 2, r: 12 }, { e: 'pompes_inclinees', s: 2, r: 10 }, { e: 'tirage_horizontal', s: 2, r: 12 }, { e: 'pont_fessier', s: 2, r: 15 }, { e: 'marche_rapide', s: 1, r: 8 }],
    flemme: [{ e: 'squat_elastique', s: 2, r: 15 }, { e: 'pompes_inclinees', s: 2, r: 10 }, { e: 'rowing_elastique', s: 2, r: 15 }, { e: 'gainage_lateral', s: 2, r: 20 }, { e: 'dead_bug', s: 2, r: 8 }],
  },
};
export const ROTATION = ['A', 'B', 'C'];

// Phases d'un bloc de 8 semaines. sets : séries en version 🟢 (null = celles de la séance),
// reps : remplace les répétitions des exercices à répétitions (null = celles de la séance), rir : marge visée, rest : repos en secondes.
const phase = (weeks, label, o) => ({ weeks, label, sets: null, reps: null, rir: 2, rest: 90, ...o });
export const BLOCK_TEMPLATES = {
  reprise: { name: 'Reprise', goal: 'L’habitude et la technique', phases: [
    phase(3, 'Découverte', { sets: 2, rir: 3 }), phase(3, 'Plus de séries', { rir: 2 }), phase(1, 'Meilleure semaine', { rir: 1 }), phase(1, 'Allègement', { sets: 2, rir: 3 })] },
  muscle: { name: 'Muscle', goal: 'Prendre du volume', phases: [
    phase(3, 'Charges lourdes', { reps: 7, rir: 2, rest: 150 }), phase(3, 'Volume', { reps: 13, rir: 2, rest: 60, sets: 4 }), phase(1, 'Pic', { rir: 1, sets: 4 }), phase(1, 'Allègement', { sets: 2, rir: 3 })] },
  force: { name: 'Force', goal: 'Soulever plus lourd', phases: [
    phase(3, 'Base de force', { reps: 6, rir: 2, rest: 180, sets: 4 }), phase(3, 'Charges lourdes', { reps: 4, rir: 2, rest: 180, sets: 5 }), phase(1, 'Test', { reps: 3, rir: 1, rest: 180 }), phase(1, 'Allègement', { sets: 2, rir: 3 })] },
  endurance: { name: 'Force et cardio', goal: 'Endurance et résistance', phases: [
    phase(3, 'Charges', { reps: 8, rir: 2, rest: 120 }), phase(3, 'Circuits', { reps: 15, rir: 2, rest: 45 }), phase(1, 'Test', { rir: 1, rest: 45 }), phase(1, 'Allègement', { sets: 2, rir: 3 })] },
  combat: { name: 'Préparation combat', goal: 'Explosivité et condition', phases: [
    phase(3, 'Renforcement', { reps: 8, rir: 2, rest: 90 }), phase(3, 'Condition', { reps: 12, rir: 2, rest: 40 }), phase(1, 'Test', { rir: 1, rest: 40 }), phase(1, 'Allègement', { sets: 2, rir: 3 })] },
};

// Macrocycles proposés selon l'objectif.
export const MACRO_TEMPLATES = {
  premier: { name: 'Remise en forme', blocks: ['reprise', 'muscle', 'endurance'] },
  muscle: { name: 'Muscle', blocks: ['muscle', 'force', 'muscle'] },
  force: { name: 'Force', blocks: ['muscle', 'force', 'force'] },
  endurance: { name: 'Endurance', blocks: ['endurance', 'muscle', 'endurance'] },
  combat: { name: 'Combat', blocks: ['force', 'combat', 'combat'] },
};

// Repères mondiaux sourcés, affichés dans les statistiques.
export const WORLD = {
  inactive: { value: 31, text: 'des adultes dans le monde ne bougent pas assez', source: 'OMS, données 2022', url: 'https://www.who.int/news/item/26-06-2024-nearly-1.8-billion-adults-at-risk-of-disease-from-not-doing-enough-physical-activity' },
  muscleDays: { value: 2, text: 'jours de renforcement musculaire par semaine au minimum recommandés par l’OMS', source: 'OMS, recommandations 2020', url: 'https://www.who.int/news-room/fact-sheets/detail/physical-activity' },
  cardio: { value: 150, text: 'minutes d’activité modérée par semaine recommandées par l’OMS', source: 'OMS', url: 'https://www.who.int/news-room/fact-sheets/detail/physical-activity' },
};
