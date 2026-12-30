// The 30 scenes as data: what covers a fart, what the trap is and what gets shouted on screen.
// How each one LOOKS lives in the client (src/scenes/<id>.js). Pure data, shared with the server.
// Cover kinds: 'look' = nobody is looking (quiet farts are safe), 'loud' = a loud noise (all are safe).
// Trap types are explained in balance.js TRAP. `sfx` is a client sound id.
const look = (id, say, sfx = '', w = 1) => ({ id, kind: 'look', say, sfx, w })
const loud = (id, say, sfx, w = 1) => ({ id, kind: 'loud', say, sfx, w })

const S = (n, id, name, short, watcher, mood, covers, trap) => ({ n, id, name, short, watcher, mood, covers, trap })

export const SCENES = [
  S(1, 'exam', 'The Exam', 'THE EXAM', 'The teacher', 'sneaky', [
    look('board', 'Writing on the board... quiet ones!', 'chalk', 1.3),
    look('papers', 'Digging through the drawer!', 'rustle'),
    loud('cough', 'COUGHING FIT! GO!', 'cough'),
    loud('bell', 'SCHOOL BELL! LET IT RIP!', 'bell', 0.8),
  ], { id: 'turn', type: 'sudden', say: 'SHE TURNED AROUND!' }),
  S(2, 'dinner', 'Fancy Dinner', 'FANCY DINNER', 'Your date', 'romance', [
    look('phone', 'Checking the phone... quiet!', 'phone'),
    look('menu', 'Hidden behind the menu!', 'rustle'),
    loud('violin', 'VIOLIN SOLO! GO!', 'violin'),
    loud('cork', 'CORK POP AND CHEERS!', 'cork', 0.8),
    look('mirror', 'Fixing the hair in the mirror!', ''),
  ], { id: 'candle', type: 'flare', say: 'THE CANDLE FLARED UP!' }),
  S(3, 'elevator', 'The Elevator', 'THE ELEVATOR', 'The passengers', 'elevator', [
    loud('mom', "Kevin's mom is on SPEAKER! GO!", 'speaker', 1.2),
    loud('rattle', 'THE CABLE RATTLES! GO!', 'rattle'),
    look('floor', 'Everyone stares at the numbers!', 'ding'),
    look('screens', 'All eyes on their phones!', 'phone'),
  ], { id: 'smell', type: 'linger', say: 'Tiny room. The smell stays...' }),
  S(4, 'movie', 'Movie Night', 'MOVIE NIGHT', 'The audience', 'movie', [
    loud('explosion', '[ MASSIVE EXPLOSIONS ]', 'explosion', 1.3),
    loud('chase', '[ TYRES SCREECHING ]', 'chase'),
    look('snack', 'Everyone dives into the popcorn!', 'popcorn'),
    look('jump', 'They all hid behind their hands!', 'gasp'),
  ], { id: 'romance', type: 'silence', say: '(quietly) The silence is so beautiful.' }),
  S(5, 'wedding', 'The Wedding', 'THE WEDDING', 'The priest', 'wedding', [
    loud('organ', 'THE ORGAN PLAYS! GO!', 'organ', 1.2),
    loud('applause', 'APPLAUSE! LET IT OUT!', 'applause'),
    loud('aunt', 'AUNT MARGE IS SOBBING! GO!', 'sob', 0.8),
    look('rings', 'They dropped the rings!', 'coin_drop'),
    look('kiss', 'All eyes on the couple!', 'aww'),
  ], { id: 'speak', type: 'silence', say: '"Speak now, or forever hold..."' }),
  S(6, 'interview', 'The Job Interview', 'THE INTERVIEW', 'The interviewer', 'office', [
    loud('printer', 'PRINTER JAM! GO!', 'printer'),
    loud('drill', 'ROADWORKS OUTSIDE! GO!', 'jackhammer', 0.8),
    look('call', 'Taking a phone call!', 'phone', 1.2),
    look('cv', 'Reading your CV...', 'rustle'),
  ], { id: 'stare', type: 'inspect', say: 'DIRECT EYE CONTACT!' }),
  S(7, 'awards', 'Awards Night', 'AWARDS NIGHT', 'The host', 'gala', [
    loud('applause', 'APPLAUSE! GO!', 'applause', 1.2),
    loud('drums', 'DRUM ROLL! GO!', 'drumroll'),
    look('envelope', 'Opening the envelope...', 'rustle'),
    look('clip', 'Everyone watches the clip!', 'projector'),
  ], { id: 'spotlight', type: 'inspect', say: 'THE SPOTLIGHT IS ON YOU!' }),
  S(8, 'library', 'The Library', 'THE LIBRARY', 'The librarian', 'quiet', [
    look('stamp', 'Busy stamping books!', 'stamp', 1.4),
    look('ladder', 'Up on the ladder!', 'creak', 1.3),
    look('shelve', 'Head in the shelves!', 'rustle'),
    loud('thunder', 'THUNDER! NOW!', 'thunder', 0.55),
    loud('books', 'THE BOOKS FELL! NOW!', 'crash', 0.45),
  ], { id: 'shush', type: 'silence', say: 'SHHHHHH!' }),
  S(9, 'dentist', 'The Dentist', 'THE DENTIST', 'The dentist', 'clinic', [
    loud('drill', 'THE DRILL! GO!', 'dentaldrill', 1.2),
    loud('suction', 'SUCTION! GO!', 'suction'),
    look('xray', 'Checking your X-ray!', 'blip'),
    look('gloves', 'Changing gloves!', 'snap'),
  ], { id: 'lean', type: 'inspect', say: 'LEANING IN REALLY CLOSE!' }),
  S(10, 'airplane', 'The Airplane', 'THE AIRPLANE', 'Your seatmate', 'travel', [
    loud('turbulence', 'TURBULENCE! GO!', 'rumble', 1.2),
    loud('baby', 'CRYING BABY! GO!', 'baby'),
    look('window', 'Looking out of the window!', ''),
    look('trolley', 'Choosing a snack!', 'trolley'),
    look('nap', 'Dozing off...', 'snore'),
  ], { id: 'silent', type: 'silence', say: 'The cabin went silent...' }),
  S(11, 'yoga', 'Yoga Class', 'YOGA CLASS', 'The instructor', 'zen', [
    loud('gong', 'GONNNG! GO!', 'gong'),
    loud('om', 'GROUP "OMMMM"! GO!', 'om', 1.2),
    look('demo', 'Showing a handstand!', 'whoosh'),
    look('mat', 'Rolling out a mat!', 'rustle'),
  ], { id: 'pose', type: 'poses', say: 'HAPPY BABY POSE! Gas builds fast!' }),
  S(12, 'museum', 'The Museum Tour', 'THE MUSEUM', 'The guide', 'classy', [
    loud('school', 'SCHOOL TRIP! GO!', 'kids'),
    loud('alarm', 'SOMEONE TOUCHED IT! GO!', 'alarm', 0.8),
    look('flash', 'Camera flashes everywhere!', 'shutter'),
    look('statue', 'Explaining the statue!', '', 1.2),
  ], { id: 'echo', type: 'echo', say: 'This hall echoes... echoes...' }),
  S(13, 'court', 'The Courtroom', 'THE COURTROOM', 'The judge', 'tense', [
    loud('gavel', 'ORDER! ORDER! GO!', 'gavel'),
    loud('uproar', 'THE GALLERY IS IN UPROAR!', 'uproar', 1.2),
    look('evidence', 'Studying the evidence!', 'rustle'),
    look('wig', 'The wig fell off!', 'boing'),
  ], { id: 'witness', type: 'inspect', say: 'YOU ARE CALLED AS A WITNESS!' }),
  S(14, 'salon', 'The Hair Salon', 'THE HAIR SALON', 'The barber', 'funky', [
    loud('dryer', 'HAIR DRYER! GO!', 'hairdryer', 1.2),
    loud('clippers', 'CLIPPERS ON! GO!', 'clippers'),
    look('gossip', 'Gossiping with the neighbour!', 'mumble'),
    look('sweep', 'Sweeping the floor!', 'sweep'),
  ], { id: 'mirror', type: 'flare', say: 'THE MIRROR SEES EVERYTHING!' }),
  S(15, 'bus', 'The Bus Ride', 'THE BUS', 'Granny', 'travel', [
    loud('engine', 'ENGINE ROARS! GO!', 'engine', 1.2),
    loud('horn', 'HOOOONK! GO!', 'horn'),
    loud('bump', 'SPEED BUMP! GO!', 'thud', 0.8),
    look('knit', 'Granny counts her stitches!', 'click'),
    look('outside', 'Everyone looks outside!', ''),
  ], { id: 'redlight', type: 'silence', say: 'RED LIGHT... total silence.' }),
  S(16, 'board', 'The Board Meeting', 'THE MEETING', 'The boss', 'office', [
    loud('laggy', 'THE CALL IS L-L-LAGGING! GO!', 'glitch'),
    loud('fan', 'THE PROJECTOR FAN! GO!', 'fan', 1.1),
    look('chart', 'Admiring the pie chart!', 'marker', 1.2),
    look('coffee', 'Coffee refill!', 'pour'),
  ], { id: 'questions', type: 'inspect', say: '"ANY QUESTIONS?"' }),
  S(17, 'opera', 'The Opera', 'THE OPERA', 'The critic', 'opera', [
    loud('crescendo', 'CRESCENDO! GO!', 'crescendo', 1.3),
    loud('highnote', 'THE HIGH NOTE! GO!', 'highnote'),
    look('notes', 'The critic is scribbling!', 'pencil'),
    look('binoculars', 'Peering through binoculars!', ''),
  ], { id: 'rest', type: 'silence', say: 'A sudden musical rest...' }),
  S(18, 'chess', 'The Chess Final', 'THE CHESS FINAL', 'Your opponent', 'tense', [
    loud('clock', 'CLOCK SLAM AND CHEERS!', 'slam'),
    loud('gasp', 'THE CROWD GASPS! GO!', 'crowdgasp'),
    look('think', 'Deep in thought...', '', 1.4),
    look('arbiter', 'Arguing with the arbiter!', 'mumble'),
  ], { id: 'silence', type: 'silence', say: 'Absolute silence, please.' }),
  S(19, 'retreat', 'The Meditation Retreat', 'THE RETREAT', 'The monk', 'zen', [
    loud('bell', 'THE GREAT BELL! GO!', 'gong'),
    loud('chimes', 'WIND CHIMES! GO!', 'chimes', 0.8),
    look('eyes', 'Eyes closed... quiet ones!', 'breath', 1.4),
    look('incense', 'Lighting the incense!', 'match'),
  ], { id: 'eye', type: 'sudden', say: 'ONE EYE OPENED!' }),
  S(20, 'news', 'Live TV News', 'LIVE TV NEWS', 'The camera', 'news', [
    loud('jingle', 'NEWS JINGLE! GO!', 'jingle'),
    loud('helicopter', 'HELICOPTER REPORT! GO!', 'helicopter', 1.1),
    look('weather', 'Over to the weather!', 'whoosh', 1.2),
    look('makeup', 'Make-up break!', 'puff'),
  ], { id: 'onair', type: 'silence', say: 'ON AIR! YOU ARE LIVE!' }),
  S(21, 'tea', 'The Royal Tea', 'ROYAL TEA', 'The Queen', 'royal', [
    loud('kettle', 'THE KETTLE SCREAMS! GO!', 'kettle'),
    loud('fanfare', 'ROYAL FANFARE! GO!', 'fanfare'),
    loud('corgi', 'CORGI ATTACK! GO!', 'bark', 0.9),
    look('sip', 'The Queen is sipping...', 'slurp', 1.3),
    look('portrait', 'Admiring her own portrait!', ''),
  ], { id: 'butler', type: 'inspect', say: 'BUTLER INSPECTION!' }),
  S(22, 'submarine', 'The Submarine', 'THE SUBMARINE', 'The captain', 'deep', [
    loud('sonar', 'SONAR PING! GO!', 'sonar'),
    loud('engine', 'FULL ENGINE POWER! GO!', 'engine', 1.1),
    look('periscope', 'Eyes on the periscope!', 'creak', 1.3),
    look('leak', 'Fixing a leak!', 'drip'),
  ], { id: 'silentrun', type: 'silence', say: 'SILENT RUNNING!' }),
  S(23, 'space', 'The Space Capsule', 'THE CAPSULE', 'The crew', 'space', [
    loud('thrusters', 'THRUSTERS! GO!', 'thruster', 1.2),
    loud('static', 'RADIO STATIC! GO!', 'static'),
    look('earth', 'Everyone looks at Earth!', '', 1.2),
    look('float', 'Chasing a floating pen!', 'boing'),
  ], { id: 'recycled', type: 'linger', say: 'Recycled air. It never fades...' }),
  S(24, 'heist', 'The Vault Heist', 'THE VAULT HEIST', 'The guards', 'heist', [
    loud('drill', 'THE DRILL BITES! GO!', 'jackhammer'),
    loud('alarmtest', 'ALARM TEST! GO!', 'alarm'),
    look('donut', 'Donut break!', 'munch', 1.2),
    look('patrol', 'The guards walk past!', 'steps', 1.1),
  ], { id: 'sensor', type: 'sensor', say: 'SOUND SENSOR ARMED!' }),
  S(25, 'haunted', 'The Haunted House', 'HAUNTED HOUSE', 'The ghost', 'spooky', [
    loud('thunder', 'THUNDER! GO!', 'thunder', 1.1),
    loud('door', 'CREEEAK... SLAM! GO!', 'slam'),
    look('wall', 'The ghost is inside the wall!', 'whoosh', 1.2),
    look('bats', 'Chasing the bats!', 'flap'),
  ], { id: 'sniff', type: 'sniff', say: 'THE GHOST SNIFFS THE AIR...' }),
  S(26, 'golf', 'The Golf Final', 'THE GOLF FINAL', 'The crowd', 'sunny', [
    loud('cheer', 'HOLE IN ONE! GO!', 'applause', 1.1),
    loud('plane', 'PLANE OVERHEAD! GO!', 'jet'),
    look('ball', 'Everyone follows the ball!', 'whoosh', 1.2),
    look('buggy', 'The buggy got stuck!', 'engine'),
  ], { id: 'putt', type: 'silence', say: 'Quiet please. Putting...' }),
  S(27, 'doctor', "The Doctor's Check-up", 'THE CHECK-UP', 'The doctor', 'clinic', [
    loud('scanner', 'THE SCANNER BANGS! GO!', 'scanner', 1.2),
    loud('trolley', 'THE TROLLEY TIPPED OVER!', 'crash', 0.8),
    look('chart', 'Writing on the chart!', 'pencil', 1.2),
    look('skeleton', 'Fixing the skeleton!', 'click'),
  ], { id: 'stethoscope', type: 'inspect', say: 'THE STETHOSCOPE! Hold it!' }),
  S(28, 'photo', 'School Photo Day', 'PHOTO DAY', 'The photographer', 'playful', [
    loud('cheese', '"CHEEEESE!" GO!', 'kids', 1.1),
    loud('flash', 'FLASH... BANG! GO!', 'flashbang'),
    look('lens', 'Changing the lens!', 'click', 1.2),
    look('tie', 'Fixing somebody\'s tie!', 'rustle'),
  ], { id: 'hold', type: 'still', say: 'HOLD STILL! 3... 2... 1...' }),
  S(29, 'guard', 'The Royal Guard', 'THE ROYAL GUARD', 'The sergeant', 'march', [
    loud('band', 'MARCHING BAND! GO!', 'band', 1.2),
    loud('cannon', 'CANNON SALUTE! GO!', 'cannon'),
    look('selfie', 'Tourists taking selfies!', 'shutter'),
    look('horse', 'The horse ate his hat!', 'neigh'),
  ], { id: 'face', type: 'inspect', say: 'FACE-TO-FACE INSPECTION!' }),
  S(30, 'summit', 'The World Peace Summit', 'THE PEACE SUMMIT', 'Every leader on Earth', 'epic', [
    loud('anthem', 'THE ANTHEM! GO!', 'anthem'),
    loud('jets', 'FIGHTER JETS! GO!', 'jet'),
    loud('translators', 'ALL TRANSLATORS AT ONCE!', 'uproar', 0.9),
    look('signing', 'Signing the treaty!', 'pencil', 1.2),
    look('photo', 'Group photo over there!', 'shutter'),
  ], { id: 'world', type: 'silence', say: 'THE WHOLE WORLD IS LISTENING' }),
]
export const SCENE_BY_ID = Object.fromEntries(SCENES.map((s) => [s.id, s]))
export const sceneAt = (n) => SCENES[n - 1] ?? SCENES[0]
