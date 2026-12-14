// Exercise library. English names follow Hevy's naming so a Hevy CSV import maps cleanly.
import { compact } from './util.js';

export const MUSCLES = {
  chest: 'Brust',
  back: 'Rücken',
  lowerback: 'Unterer Rücken',
  traps: 'Nacken',
  shoulders: 'Schultern',
  biceps: 'Bizeps',
  triceps: 'Trizeps',
  forearms: 'Unterarme',
  abs: 'Bauch',
  quads: 'Quadrizeps',
  hamstrings: 'Beinbeuger',
  glutes: 'Gesäß',
  calves: 'Waden',
  adductors: 'Adduktoren',
  abductors: 'Abduktoren',
  fullbody: 'Ganzkörper',
  cardio: 'Cardio',
  other: 'Sonstiges',
};

export const EQUIP = {
  barbell: 'Langhantel',
  dumbbell: 'Kurzhantel',
  cable: 'Kabelzug',
  machine: 'Maschine',
  smith: 'Multipresse',
  ezbar: 'SZ-Stange',
  trapbar: 'Trap Bar',
  kettlebell: 'Kettlebell',
  plate: 'Hantelscheibe',
  band: 'Widerstandsband',
  bodyweight: 'Körpergewicht',
  cardio: 'Cardio-Gerät',
  other: 'Sonstiges',
};

// English equipment words as they appear in Hevy titles, e.g. "Bench Press (Barbell)"
const EQUIP_EN = {
  barbell: 'barbell',
  dumbbell: 'dumbbell',
  cable: 'cable',
  machine: 'machine',
  smith: 'smith machine',
  ezbar: 'ez bar',
  trapbar: 'trap bar',
  kettlebell: 'kettlebell',
  plate: 'plate',
  band: 'band',
  bodyweight: 'bodyweight',
};

export const TYPES = {
  weight: 'Gewicht × Wiederholungen',
  bodyweight: 'Körpergewicht (+ Zusatzgewicht)',
  assisted: 'Unterstützt (− Gewicht)',
  duration: 'Dauer',
  cardio: 'Distanz & Dauer',
};

// [english, deutsch, muscle, equipment, type = 'weight', flags]  flags: 'u' = usually done unilaterally
const RAW = [
  // Brust
  ['Bench Press (Barbell)', 'Bankdrücken (Langhantel)', 'chest', 'barbell'],
  ['Bench Press (Dumbbell)', 'Bankdrücken (Kurzhantel)', 'chest', 'dumbbell'],
  ['Bench Press (Smith Machine)', 'Bankdrücken (Multipresse)', 'chest', 'smith'],
  ['Incline Bench Press (Barbell)', 'Schrägbankdrücken (Langhantel)', 'chest', 'barbell'],
  ['Incline Bench Press (Dumbbell)', 'Schrägbankdrücken (Kurzhantel)', 'chest', 'dumbbell'],
  ['Incline Bench Press (Smith Machine)', 'Schrägbankdrücken (Multipresse)', 'chest', 'smith'],
  ['Decline Bench Press (Barbell)', 'Negativ-Bankdrücken (Langhantel)', 'chest', 'barbell'],
  ['Decline Bench Press (Dumbbell)', 'Negativ-Bankdrücken (Kurzhantel)', 'chest', 'dumbbell'],
  ['Chest Press (Machine)', 'Brustpresse (Maschine)', 'chest', 'machine'],
  ['Incline Chest Press (Machine)', 'Schräge Brustpresse (Maschine)', 'chest', 'machine'],
  ['Iso-Lateral Chest Press (Machine)', 'Iso-Lateral Brustpresse (Maschine)', 'chest', 'machine'],
  ['Chest Fly (Dumbbell)', 'Fliegende (Kurzhantel)', 'chest', 'dumbbell'],
  ['Incline Chest Fly (Dumbbell)', 'Schräge Fliegende (Kurzhantel)', 'chest', 'dumbbell'],
  ['Butterfly (Pec Deck)', 'Butterfly (Maschine)', 'chest', 'machine'],
  ['Cable Fly Crossovers', 'Cable Crossover (Kabelzug)', 'chest', 'cable'],
  ['Low Cable Fly Crossovers', 'Cable Crossover von unten (Kabelzug)', 'chest', 'cable'],
  ['Push Up', 'Liegestütz', 'chest', 'bodyweight', 'bodyweight'],
  ['Incline Push Ups', 'Liegestütz, Hände erhöht', 'chest', 'bodyweight', 'bodyweight'],
  ['Decline Push Up', 'Liegestütz, Füße erhöht', 'chest', 'bodyweight', 'bodyweight'],
  ['Diamond Push Up', 'Diamond-Liegestütz', 'triceps', 'bodyweight', 'bodyweight'],
  ['Chest Dip', 'Dips (Brust)', 'chest', 'bodyweight', 'bodyweight'],
  ['Chest Dip (Assisted)', 'Dips (Brust, unterstützt)', 'chest', 'machine', 'assisted'],
  ['Pullover (Dumbbell)', 'Überzüge (Kurzhantel)', 'chest', 'dumbbell'],

  // Rücken
  ['Deadlift (Barbell)', 'Kreuzheben (Langhantel)', 'lowerback', 'barbell'],
  ['Sumo Deadlift', 'Kreuzheben Sumo (Langhantel)', 'glutes', 'barbell'],
  ['Trap Bar Deadlift', 'Kreuzheben (Trap Bar)', 'lowerback', 'trapbar'],
  ['Deadlift (Dumbbell)', 'Kreuzheben (Kurzhantel)', 'lowerback', 'dumbbell'],
  ['Rack Pull', 'Rack Pulls (Langhantel)', 'lowerback', 'barbell'],
  ['Romanian Deadlift (Barbell)', 'Rumänisches Kreuzheben (Langhantel)', 'hamstrings', 'barbell'],
  ['Romanian Deadlift (Dumbbell)', 'Rumänisches Kreuzheben (Kurzhantel)', 'hamstrings', 'dumbbell'],
  ['Straight Leg Deadlift', 'Kreuzheben mit gestreckten Beinen', 'hamstrings', 'barbell'],
  ['Single Leg Romanian Deadlift (Dumbbell)', 'Einbeiniges rumänisches Kreuzheben (Kurzhantel)', 'hamstrings', 'dumbbell', 'weight', 'u'],
  ['Good Morning (Barbell)', 'Good Mornings (Langhantel)', 'hamstrings', 'barbell'],
  ['Back Extension (Hyperextension)', 'Hyperextensions', 'lowerback', 'bodyweight', 'bodyweight'],
  ['Back Extension (Machine)', 'Rückenstrecker (Maschine)', 'lowerback', 'machine'],
  ['Bent Over Row (Barbell)', 'Vorgebeugtes Rudern (Langhantel)', 'back', 'barbell'],
  ['Pendlay Row (Barbell)', 'Pendlay-Rudern (Langhantel)', 'back', 'barbell'],
  ['Bent Over Row (Dumbbell)', 'Vorgebeugtes Rudern (Kurzhantel)', 'back', 'dumbbell'],
  ['Dumbbell Row', 'Einarmiges Rudern (Kurzhantel)', 'back', 'dumbbell', 'weight', 'u'],
  ['T Bar Row', 'T-Bar-Rudern', 'back', 'barbell'],
  ['Chest Supported Incline Row (Dumbbell)', 'Rudern auf der Schrägbank (Kurzhantel)', 'back', 'dumbbell'],
  ['Seated Cable Row - V Grip (Cable)', 'Rudern sitzend, enger Griff (Kabelzug)', 'back', 'cable'],
  ['Seated Cable Row - Bar Wide Grip', 'Rudern sitzend, breiter Griff (Kabelzug)', 'back', 'cable'],
  ['Single Arm Cable Row', 'Einarmiges Rudern (Kabelzug)', 'back', 'cable', 'weight', 'u'],
  ['Seated Row (Machine)', 'Rudern sitzend (Maschine)', 'back', 'machine'],
  ['Iso-Lateral Row (Machine)', 'Iso-Lateral Rudern (Maschine)', 'back', 'machine'],
  ['Iso-Lateral High Row (Machine)', 'Iso-Lateral High Row (Maschine)', 'back', 'machine'],
  ['Lat Pulldown (Cable)', 'Latziehen (Kabelzug)', 'back', 'cable'],
  ['Lat Pulldown - Close Grip (Cable)', 'Latziehen, enger Griff (Kabelzug)', 'back', 'cable'],
  ['Reverse Grip Lat Pulldown (Cable)', 'Latziehen Untergriff (Kabelzug)', 'back', 'cable'],
  ['Lat Pulldown (Machine)', 'Latziehen (Maschine)', 'back', 'machine'],
  ['Single Arm Lat Pulldown', 'Einarmiges Latziehen (Kabelzug)', 'back', 'cable', 'weight', 'u'],
  ['Straight Arm Lat Pulldown (Cable)', 'Überzüge am Kabel, gestreckte Arme', 'back', 'cable'],
  ['Pull Up', 'Klimmzüge', 'back', 'bodyweight', 'bodyweight'],
  ['Wide Pull Up', 'Klimmzüge, breiter Griff', 'back', 'bodyweight', 'bodyweight'],
  ['Neutral Grip Pull Up', 'Klimmzüge, neutraler Griff', 'back', 'bodyweight', 'bodyweight'],
  ['Chin Up', 'Klimmzüge Untergriff', 'back', 'bodyweight', 'bodyweight'],
  ['Pull Up (Assisted)', 'Klimmzüge (unterstützt)', 'back', 'machine', 'assisted'],
  ['Chin Up (Assisted)', 'Klimmzüge Untergriff (unterstützt)', 'back', 'machine', 'assisted'],
  ['Inverted Row', 'Rudern am Körper (Inverted Row)', 'back', 'bodyweight', 'bodyweight'],
  ['Shrug (Barbell)', 'Shrugs (Langhantel)', 'traps', 'barbell'],
  ['Shrug (Dumbbell)', 'Shrugs (Kurzhantel)', 'traps', 'dumbbell'],
  ['Shrug (Machine)', 'Shrugs (Maschine)', 'traps', 'machine'],
  ['Shrug (Smith Machine)', 'Shrugs (Multipresse)', 'traps', 'smith'],

  // Schultern
  ['Overhead Press (Barbell)', 'Schulterdrücken stehend (Langhantel)', 'shoulders', 'barbell'],
  ['Seated Overhead Press (Barbell)', 'Schulterdrücken sitzend (Langhantel)', 'shoulders', 'barbell'],
  ['Shoulder Press (Dumbbell)', 'Schulterdrücken (Kurzhantel)', 'shoulders', 'dumbbell'],
  ['Seated Shoulder Press (Machine)', 'Schulterpresse (Maschine)', 'shoulders', 'machine'],
  ['Overhead Press (Smith Machine)', 'Schulterdrücken (Multipresse)', 'shoulders', 'smith'],
  ['Arnold Press (Dumbbell)', 'Arnold Press (Kurzhantel)', 'shoulders', 'dumbbell'],
  ['Push Press', 'Push Press (Langhantel)', 'shoulders', 'barbell'],
  ['Landmine Press', 'Landmine Press', 'shoulders', 'barbell'],
  ['Pike Pushup', 'Pike-Liegestütz', 'shoulders', 'bodyweight', 'bodyweight'],
  ['Lateral Raise (Dumbbell)', 'Seitheben (Kurzhantel)', 'shoulders', 'dumbbell'],
  ['Lateral Raise (Cable)', 'Seitheben (Kabelzug)', 'shoulders', 'cable'],
  ['Lateral Raise (Machine)', 'Seitheben (Maschine)', 'shoulders', 'machine'],
  ['Front Raise (Dumbbell)', 'Frontheben (Kurzhantel)', 'shoulders', 'dumbbell'],
  ['Front Raise (Cable)', 'Frontheben (Kabelzug)', 'shoulders', 'cable'],
  ['Front Raise (Plate)', 'Frontheben (Hantelscheibe)', 'shoulders', 'plate'],
  ['Upright Row (Barbell)', 'Aufrechtes Rudern (Langhantel)', 'shoulders', 'barbell'],
  ['Upright Row (Cable)', 'Aufrechtes Rudern (Kabelzug)', 'shoulders', 'cable'],
  ['Face Pull', 'Face Pulls (Kabelzug)', 'shoulders', 'cable'],
  ['Reverse Fly (Dumbbell)', 'Reverse Flys (Kurzhantel)', 'shoulders', 'dumbbell'],
  ['Rear Delt Reverse Fly (Cable)', 'Reverse Flys (Kabelzug)', 'shoulders', 'cable'],
  ['Rear Delt Reverse Fly (Machine)', 'Reverse Butterfly (Maschine)', 'shoulders', 'machine'],

  // Bizeps
  ['Bicep Curl (Barbell)', 'Bizepscurls (Langhantel)', 'biceps', 'barbell'],
  ['EZ Bar Biceps Curl', 'Bizepscurls (SZ-Stange)', 'biceps', 'ezbar'],
  ['Bicep Curl (Dumbbell)', 'Bizepscurls (Kurzhantel)', 'biceps', 'dumbbell'],
  ['Bicep Curl (Cable)', 'Bizepscurls (Kabelzug)', 'biceps', 'cable'],
  ['Bicep Curl (Machine)', 'Bizepscurls (Maschine)', 'biceps', 'machine'],
  ['Hammer Curl (Dumbbell)', 'Hammercurls (Kurzhantel)', 'biceps', 'dumbbell'],
  ['Hammer Curl (Cable)', 'Hammercurls (Kabelzug, Seil)', 'biceps', 'cable'],
  ['Preacher Curl (Barbell)', 'Scottcurls (Langhantel/SZ)', 'biceps', 'barbell'],
  ['Preacher Curl (Dumbbell)', 'Scottcurls (Kurzhantel)', 'biceps', 'dumbbell'],
  ['Preacher Curl (Machine)', 'Scottcurls (Maschine)', 'biceps', 'machine'],
  ['Seated Incline Curl (Dumbbell)', 'Schrägbankcurls (Kurzhantel)', 'biceps', 'dumbbell'],
  ['Concentration Curl', 'Konzentrationscurls (Kurzhantel)', 'biceps', 'dumbbell', 'weight', 'u'],
  ['Spider Curl (Dumbbell)', 'Spider Curls (Kurzhantel)', 'biceps', 'dumbbell'],
  ['Bayesian Curl (Cable)', 'Bayesian Curls (Kabelzug)', 'biceps', 'cable', 'weight', 'u'],
  ['Reverse Curl (Barbell)', 'Reverse Curls (Langhantel)', 'forearms', 'barbell'],

  // Trizeps
  ['Triceps Pushdown', 'Trizepsdrücken (Kabelzug, Stange)', 'triceps', 'cable'],
  ['Triceps Rope Pushdown', 'Trizepsdrücken (Kabelzug, Seil)', 'triceps', 'cable'],
  ['Triceps Extension (Cable)', 'Trizepsstrecken über Kopf (Kabelzug)', 'triceps', 'cable'],
  ['Triceps Extension (Dumbbell)', 'Trizepsstrecken über Kopf (Kurzhantel)', 'triceps', 'dumbbell'],
  ['Triceps Extension (Machine)', 'Trizepsmaschine', 'triceps', 'machine'],
  ['Skullcrusher (Barbell)', 'French Press / Skullcrusher (Langhantel/SZ)', 'triceps', 'barbell'],
  ['Skullcrusher (Dumbbell)', 'French Press / Skullcrusher (Kurzhantel)', 'triceps', 'dumbbell'],
  ['Close Grip Bench Press', 'Enges Bankdrücken (Langhantel)', 'triceps', 'barbell'],
  ['Triceps Kickback (Dumbbell)', 'Trizeps-Kickbacks (Kurzhantel)', 'triceps', 'dumbbell'],
  ['Triceps Kickback (Cable)', 'Trizeps-Kickbacks (Kabelzug)', 'triceps', 'cable'],
  ['Triceps Dip', 'Dips (Trizeps)', 'triceps', 'bodyweight', 'bodyweight'],
  ['Triceps Dip (Assisted)', 'Dips (Trizeps, unterstützt)', 'triceps', 'machine', 'assisted'],
  ['Bench Dip', 'Bank-Dips', 'triceps', 'bodyweight', 'bodyweight'],
  ['Seated Dip Machine', 'Dip-Maschine', 'triceps', 'machine'],

  // Unterarme
  ['Wrist Curl (Barbell)', 'Handgelenkcurls (Langhantel)', 'forearms', 'barbell'],
  ['Wrist Curl (Dumbbell)', 'Handgelenkcurls (Kurzhantel)', 'forearms', 'dumbbell'],
  ['Reverse Wrist Curl (Barbell)', 'Reverse Handgelenkcurls (Langhantel)', 'forearms', 'barbell'],
  ['Dead Hang', 'Hängen an der Stange (Dead Hang)', 'forearms', 'bodyweight', 'duration'],

  // Bauch
  ['Crunch', 'Crunches', 'abs', 'bodyweight', 'bodyweight'],
  ['Cable Crunch', 'Kabel-Crunches (Kabelzug)', 'abs', 'cable'],
  ['Crunch (Machine)', 'Bauchmaschine (Crunch)', 'abs', 'machine'],
  ['Decline Crunch', 'Crunches auf der Negativbank', 'abs', 'bodyweight', 'bodyweight'],
  ['Bicycle Crunch', 'Fahrrad-Crunches', 'abs', 'bodyweight', 'bodyweight'],
  ['Sit Up', 'Sit-ups', 'abs', 'bodyweight', 'bodyweight'],
  ['Hanging Leg Raise', 'Beinheben hängend', 'abs', 'bodyweight', 'bodyweight'],
  ['Hanging Knee Raise', 'Knieheben hängend', 'abs', 'bodyweight', 'bodyweight'],
  ['Knee Raise Parallel Bars', "Knieheben am Barren (Captain's Chair)", 'abs', 'bodyweight', 'bodyweight'],
  ['Lying Leg Raise', 'Beinheben liegend', 'abs', 'bodyweight', 'bodyweight'],
  ['Russian Twist', 'Russian Twist', 'abs', 'bodyweight', 'bodyweight'],
  ['Ab Wheel', 'Bauchroller (Ab Wheel)', 'abs', 'other', 'bodyweight'],
  ['Dead Bug', 'Dead Bug', 'abs', 'bodyweight', 'bodyweight'],
  ['Plank', 'Unterarmstütz (Plank)', 'abs', 'bodyweight', 'duration'],
  ['Side Plank', 'Seitstütz', 'abs', 'bodyweight', 'duration', 'u'],
  ['Pallof Press', 'Pallof Press (Kabelzug)', 'abs', 'cable', 'weight', 'u'],
  ['Side Bend (Dumbbell)', 'Seitbeugen (Kurzhantel)', 'abs', 'dumbbell', 'weight', 'u'],

  // Beine: Quadrizeps
  ['Squat (Barbell)', 'Kniebeuge (Langhantel)', 'quads', 'barbell'],
  ['Front Squat', 'Frontkniebeuge (Langhantel)', 'quads', 'barbell'],
  ['Squat (Smith Machine)', 'Kniebeuge (Multipresse)', 'quads', 'smith'],
  ['Goblet Squat', 'Goblet Squat (Kurzhantel)', 'quads', 'dumbbell'],
  ['Squat (Bodyweight)', 'Kniebeuge (Körpergewicht)', 'quads', 'bodyweight', 'bodyweight'],
  ['Hack Squat (Machine)', 'Hackenschmidt-Kniebeuge (Maschine)', 'quads', 'machine'],
  ['Pendulum Squat (Machine)', 'Pendel-Kniebeuge (Maschine)', 'quads', 'machine'],
  ['Belt Squat (Machine)', 'Belt Squat (Maschine)', 'quads', 'machine'],
  ['Leg Press (Machine)', 'Beinpresse (Maschine)', 'quads', 'machine'],
  ['Leg Press Horizontal (Machine)', 'Beinpresse horizontal (Maschine)', 'quads', 'machine'],
  ['Leg Extension (Machine)', 'Beinstrecker (Maschine)', 'quads', 'machine'],
  ['Bulgarian Split Squat', 'Bulgarische Kniebeuge (Kurzhantel)', 'quads', 'dumbbell', 'weight', 'u'],
  ['Split Squat (Dumbbell)', 'Split Squat (Kurzhantel)', 'quads', 'dumbbell', 'weight', 'u'],
  ['Lunge (Dumbbell)', 'Ausfallschritte (Kurzhantel)', 'quads', 'dumbbell', 'weight', 'u'],
  ['Lunge (Barbell)', 'Ausfallschritte (Langhantel)', 'quads', 'barbell', 'weight', 'u'],
  ['Walking Lunge (Dumbbell)', 'Ausfallschritte gehend (Kurzhantel)', 'quads', 'dumbbell', 'weight', 'u'],
  ['Reverse Lunge (Dumbbell)', 'Ausfallschritte rückwärts (Kurzhantel)', 'quads', 'dumbbell', 'weight', 'u'],
  ['Step Up', 'Step-ups (Kurzhantel)', 'quads', 'dumbbell', 'weight', 'u'],
  ['Sissy Squat', 'Sissy Squat', 'quads', 'bodyweight', 'bodyweight'],
  ['Wall Sit', 'Wandsitzen', 'quads', 'bodyweight', 'duration'],

  // Beinbeuger
  ['Lying Leg Curl (Machine)', 'Beinbeuger liegend (Maschine)', 'hamstrings', 'machine'],
  ['Seated Leg Curl (Machine)', 'Beinbeuger sitzend (Maschine)', 'hamstrings', 'machine'],
  ['Standing Leg Curl (Machine)', 'Beinbeuger stehend (Maschine)', 'hamstrings', 'machine', 'weight', 'u'],
  ['Nordic Hamstring Curls', 'Nordic Curls', 'hamstrings', 'bodyweight', 'bodyweight'],
  ['Glute Ham Raise', 'Glute-Ham-Raise', 'hamstrings', 'bodyweight', 'bodyweight'],

  // Gesäß, Adduktoren, Abduktoren
  ['Hip Thrust (Barbell)', 'Hip Thrust (Langhantel)', 'glutes', 'barbell'],
  ['Hip Thrust (Machine)', 'Hip Thrust (Maschine)', 'glutes', 'machine'],
  ['Hip Thrust (Smith Machine)', 'Hip Thrust (Multipresse)', 'glutes', 'smith'],
  ['Glute Bridge', 'Glute Bridge', 'glutes', 'bodyweight', 'bodyweight'],
  ['Glute Kickback (Cable)', 'Glute Kickbacks (Kabelzug)', 'glutes', 'cable', 'weight', 'u'],
  ['Glute Kickback (Machine)', 'Glute Kickbacks (Maschine)', 'glutes', 'machine', 'weight', 'u'],
  ['Cable Pull Through', 'Cable Pull-Through (Kabelzug)', 'glutes', 'cable'],
  ['Kettlebell Swing', 'Kettlebell Swings', 'glutes', 'kettlebell'],
  ['Hip Abduction (Machine)', 'Abduktoren (Maschine)', 'abductors', 'machine'],
  ['Hip Adduction (Machine)', 'Adduktoren (Maschine)', 'adductors', 'machine'],

  // Waden
  ['Standing Calf Raise (Machine)', 'Wadenheben stehend (Maschine)', 'calves', 'machine'],
  ['Seated Calf Raise', 'Wadenheben sitzend (Maschine)', 'calves', 'machine'],
  ['Calf Press (Machine)', 'Wadendrücken an der Beinpresse', 'calves', 'machine'],
  ['Standing Calf Raise (Smith Machine)', 'Wadenheben (Multipresse)', 'calves', 'smith'],
  ['Standing Calf Raise (Dumbbell)', 'Wadenheben (Kurzhantel)', 'calves', 'dumbbell'],
  ['Standing Calf Raise', 'Wadenheben (Körpergewicht)', 'calves', 'bodyweight', 'bodyweight'],

  // Ganzkörper
  ['Power Clean', 'Power Clean (Langhantel)', 'fullbody', 'barbell'],
  ['Burpee', 'Burpees', 'fullbody', 'bodyweight', 'bodyweight'],

  // Cardio
  ['Running', 'Laufen', 'cardio', 'other', 'cardio'],
  ['Treadmill', 'Laufband', 'cardio', 'cardio', 'cardio'],
  ['Walking', 'Gehen', 'cardio', 'other', 'cardio'],
  ['Cycling', 'Radfahren', 'cardio', 'other', 'cardio'],
  ['Stationary Bike', 'Ergometer (Rad)', 'cardio', 'cardio', 'cardio'],
  ['Rowing Machine', 'Rudergerät', 'cardio', 'cardio', 'cardio'],
  ['Elliptical Trainer', 'Crosstrainer', 'cardio', 'cardio', 'cardio'],
  ['Stair Machine', 'Stepper / Treppensteiger', 'cardio', 'cardio', 'cardio'],
  ['Swimming', 'Schwimmen', 'cardio', 'other', 'cardio'],
  ['Jump Rope', 'Seilspringen', 'cardio', 'other', 'duration'],
];

export const slug = (s) =>
  String(s)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export const LIBRARY = RAW.map(([en, de, muscle, equip, type = 'weight', flags = '']) => ({
  id: slug(en),
  en,
  de,
  muscle,
  equip,
  type,
  uni: flags.includes('u'),
}));

export const LIB_MAP = new Map(LIBRARY.map((e) => [e.id, e]));

// Hevy names that differ from ours (normalized key -> our id). Extend when an import reports unmatched names.
const ALIASES = {
  'Squat (Bodyweight)': 'squat-bodyweight',
  'Air Squats': 'squat-bodyweight',
  'Lat Pulldown - Wide Grip (Cable)': 'lat-pulldown-cable',
  'Seated Cable Row - Bar Grip': 'seated-cable-row-bar-wide-grip',
  'Chest Fly (Machine)': 'butterfly-pec-deck',
  'Pec Deck (Machine)': 'butterfly-pec-deck',
  'Triceps Pushdown (Cable)': 'triceps-pushdown',
  'Triceps Rope Pushdown (Cable)': 'triceps-rope-pushdown',
  'Overhead Triceps Extension (Cable)': 'triceps-extension-cable',
  'Rope Cable Curl': 'hammer-curl-cable',
  'Preacher Curl (EZ Bar)': 'preacher-curl-barbell',
  'Skullcrusher (EZ Bar)': 'skullcrusher-barbell',
  'Sumo Deadlift (Barbell)': 'sumo-deadlift',
  'Hip Thrust': 'hip-thrust-barbell',
  'Pull Up (Weighted)': 'pull-up',
  'Chin Up (Weighted)': 'chin-up',
  'Chest Dip (Weighted)': 'chest-dip',
  'Triceps Dip (Weighted)': 'triceps-dip',
  'Calf Press on Leg Press': 'calf-press-machine',
  'Seated Calf Raise (Machine)': 'seated-calf-raise',
  'Leg Curl (Machine)': 'lying-leg-curl-machine',
  'Hyperextension': 'back-extension-hyperextension',
  'Front Squat (Barbell)': 'front-squat',
  'Shoulder Press (Machine)': 'seated-shoulder-press-machine',
  'Kettlebell Swing (Kettlebell)': 'kettlebell-swing',
};

// Build a lookup that resolves exercise titles (English or German, Hevy-style) to our ids.
export function buildNameIndex(list) {
  const exact = new Map();
  const byBase = new Map(); // base name without "(...)" -> [exercise]
  const add = (name, id) => {
    const k = compact(name);
    if (k && !exact.has(k)) exact.set(k, id);
  };
  for (const ex of list) {
    add(ex.en, ex.id);
    add(ex.de, ex.id);
    const base = compact(ex.en.replace(/\s*\(.*?\)\s*/g, ' '));
    if (!byBase.has(base)) byBase.set(base, []);
    byBase.get(base).push(ex);
  }
  for (const [name, id] of Object.entries(ALIASES)) add(name, id);
  return { exact, byBase };
}

const UNI_PREFIX = /^(single[\s-]?arm|single[\s-]?leg|one[\s-]?arm|one[\s-]?leg|unilateral)\s+/i;

function matchPlain(name, idx) {
  const hit = idx.exact.get(compact(name));
  if (hit) return hit;
  const paren = name.match(/\(([^)]*)\)/);
  const base = compact(name.replace(/\s*\(.*?\)\s*/g, ' '));
  const cands = idx.byBase.get(base) || [];
  if (cands.length === 1) return cands[0].id;
  if (cands.length > 1 && paren) {
    const want = compact(paren[1]);
    const m = cands.find((c) => compact(EQUIP_EN[c.equip] || '') === want);
    if (m) return m.id;
  }
  return null;
}

// -> { id, uni } or null
export function matchExercise(name, idx) {
  const id = matchPlain(name, idx);
  if (id) return { id, uni: null };
  if (UNI_PREFIX.test(name)) {
    const stripped = name.replace(UNI_PREFIX, '');
    const sid = matchPlain(stripped, idx);
    if (sid) return { id: sid, uni: true };
  }
  return null;
}
