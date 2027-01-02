// Filoguidato — battaglia campale: le regole di Caposaldo (pedine, armi, morale, feriti, trincee, rifornimenti, capisaldi, avversario)
// portate sul mondo 3D distruttibile. Logica pura: nessuna grafica qui. Coordinate della simulazione: x verso est, y verso sud (in metri),
// con l'origine nell'angolo nord-ovest del campo di battaglia; la vista le traduce in coordinate del mondo.
export const G = {};
let W = 6000, H = 4000; const C = 10;
G.setSize = (w, h) => { W = w; H = h; G.W = w; G.H = h; };
G.setSize(W, H);
  const NAMES = ['Pietranera', 'Castelvento', 'Roccalupa', 'Montefosco', 'Valdoro', 'Casalbruna', 'Pontesalice', 'Borgoalto',
    'Fontechiara', 'Serravento', 'Colleombra', 'Rivafredda', 'Torrebassa', 'Campolungo', 'Montegrigio', 'Selvascura', 'Pratofermo',
    'Poggiovento', 'Casalnebbia', 'Fossalupa', 'Vignarossa', 'Pietrasecca', 'Borgospino', 'Collefreddo', 'Querciabassa', 'Ripalunga',
    'Castelbrina', 'Fornovecchio', 'Molinaspro', 'Campofumo', 'Torrespina', 'Guadolento', 'Pianogelo', 'Boscotondo', 'Cimalta',
    'Fontesecca', 'Lagomuto', 'Acquamorta', 'Sassorosso', 'Valcupa', 'Pontenero', 'Costabruna', 'Roccaspina', 'Pradamaro',
    'Montecenere', 'Fossombra', 'Casalgrigio', 'Vallescura', 'Poggiorotto', 'Santalba', 'Chiusaforte', 'Ortolungo', 'Pievebassa',
    'Canneto Alto', 'Mulinvecchio', 'Serrabruna', 'Corvara', 'Gualdorosso', 'Fratta', 'Stagnomorto'];
  G.NAMES = NAMES;

  // Campo di battaglia: 9600 x 6400 metri. Un'unità di mappa è un metro: misure, velocità e gittate sono quelle vere.
  // La griglia del terreno ha il passo di 10 m, quanto basta per vie e case a misura reale.
  G.CELL = 10;
  G.START_PTS = 2600; G.STRIKE_COST = 90; G.STRIKE_CD = 30;

  G.SIDE = [
    { name: 'Tu', col: '#2a708d', dark: '#143a4b', light: '#8cc3d8' },
    { name: 'Nemico', col: '#b5502c', dark: '#5e2613', light: '#eab196' }
  ];
  G.CATS = [['LOG', 'Comando'], ['FAN', 'Fanteria'], ['ESP', 'Ricognizione'], ['COR', 'Corazzati'], ['ART', 'Artiglieria'], ['CA', 'Contraerea'], ['ELI', 'Elicotteri']];
  G.STATES = ['Saldo', 'Scosso', 'Inchiodato', 'In rotta'];

  // Arma: r gittata utile (m), cd ricarica (s), acc precisione, dmg danno ai bersagli leggeri,
  // pen classe di corazza perforata (0-3), ap danno ai corazzati, sup soppressione,
  // ammo colpi (0 = illimitati), sc costo di rifornimento per colpo, spd velocità del colpo (m/s; per il tiro
  // curvo è la velocità media in orizzontale), blast raggio in cui le schegge fanno danno (m), disp dispersione (m).
  const wp = (n, kind, o) => Object.assign({
    n, kind, r: 500, min: 0, cd: 1, acc: .5, dmg: 0, pen: 0, ap: 0, sup: 3, ammo: 0, sc: 2, still: false,
    aa: 0, aaR: 0, aaDmg: 0, ind: false, blast: 0, disp: 0, aim: 0, spd: 900, hardOnly: false, softOnly: false
  }, o);
  const mg = r => wp('Mitragliatrice', 'mg', { r: r || 700, cd: .45, acc: .36, dmg: .3, sup: 3.5, softOnly: true, spd: 850 });

  // speed = velocità fuori strada, road = su strada (m/s); vis = distanza a cui si scorge un mezzo allo scoperto (m);
  // ht = altezza degli occhi e della sagoma (m), per la linea di vista sopra dossi, case e boschi.
  G.UNITS = {
    cmd: { name: 'Comando', nick: 'Faro', cat: 'LOG', cost: 110, hp: 8, armor: 1, kind: 'veh', speed: 10, road: 18, vis: 2000, ht: 2.5, stealth: .8, cmd: true,
      txt: 'Conquista i capisaldi restando fermo al loro interno. Rincuora le unità vicine.', w: [mg(800)] },
    sup: { name: 'Rifornimenti', nick: 'Mulo', cat: 'LOG', cost: 50, hp: 6, armor: 0, kind: 'veh', speed: 8, road: 24, vis: 1200, ht: 2.8, stealth: 1, stock: 500,
      txt: 'Da fermo ripara e rifornisce di munizioni chi gli sta accanto. Si ricarica al punto d\'ingresso.', w: [] },
    med: { name: 'Sanitari', nick: 'Sanitari', cat: 'LOG', cost: 45, hp: 6, armor: 1, kind: 'veh', speed: 10, road: 18, vis: 1200, ht: 2.5, stealth: 1, med: true,
      txt: 'Da fermo manda i barellieri a raccogliere i feriti nei dintorni, li cura e li rimanda alla loro squadra. Con il rifornimento automatico va da solo dove ci sono feriti.', w: [] },
    inf: { name: 'Fucilieri', nick: 'Fucilieri', cat: 'FAN', cost: 40, hp: 10, armor: 0, kind: 'inf', speed: 2, vis: 1600, ht: 1.6, stealth: .5,
      txt: 'Forti in boschi e paesi. Scavano trincee, assaltano gli edifici, soccorrono i feriti. Su strada viaggiano in camion.',
      w: [wp('Fucili', 'mg', { r: 500, cd: .45, acc: .4, dmg: .28, sup: 3, softOnly: true, spd: 900 }),
        wp('Lanciarazzi', 'rkt', { r: 300, cd: 8, acc: .55, dmg: 1, pen: 2, ap: 4, sup: 20, ammo: 5, sc: 6, spd: 290, hardOnly: true }),
        wp('Bombe a mano', 'gren', { r: 45, cd: 7, acc: .7, dmg: 1.3, blast: 9, sup: 32, ammo: 8, sc: 2, softOnly: true, spd: 14, gren: true })] },
    at: { name: 'Controcarro', nick: 'Controcarro', cat: 'FAN', cost: 55, hp: 5, armor: 0, kind: 'inf', speed: 1.8, vis: 2400, ht: 1.4, stealth: .4,
      txt: 'Missili a lunga gittata contro i corazzati. Deve stare ferma per tirare. Su strada viaggia in camion.',
      w: [wp('Missile', 'msl', { r: 2000, min: 100, cd: 10, acc: .72, pen: 3, ap: 6.5, sup: 30, ammo: 6, sc: 12, still: true, spd: 160, hardOnly: true }),
        wp('Carabine', 'mg', { r: 400, cd: .6, acc: .35, dmg: .2, sup: 2.5, softOnly: true, spd: 900 })] },
    rec: { name: 'Esploratori', nick: 'Volpe', cat: 'ESP', cost: 45, hp: 6, armor: 1, kind: 'veh', speed: 12.5, road: 30, vis: 4000, ht: 2, optics: .6, stealth: .45,
      txt: 'Vede lontano e scova chi si nasconde. Poco armato.', w: [mg(800)] },
    ifv: { name: 'Blindato', nick: 'Tasso', cat: 'COR', cost: 70, hp: 9, armor: 1, kind: 'veh', speed: 11, road: 17, vis: 2600, ht: 2.6, stealth: 1,
      txt: 'Veloce, cannoncino a raffica. Può tirare anche agli elicotteri.',
      w: [wp('Cannoncino', 'auto', { r: 1300, cd: .35, acc: .42, dmg: .4, pen: 1, ap: .9, sup: 4, aa: 1, aaR: 2000, aaDmg: .5, spd: 1100 })] },
    tank: { name: 'Carro medio', nick: 'Cinghiale', cat: 'COR', cost: 115, hp: 10, armor: 2, kind: 'veh', speed: 11.5, road: 18, vis: 2800, ht: 2.4, stealth: 1,
      txt: 'Il tuttofare: buona corazza, buon cannone.',
      w: [wp('Cannone', 'gun', { r: 1500, cd: 5.5, acc: .62, dmg: 2.2, blast: 20, pen: 2, ap: 5, sup: 28, ammo: 36, sc: 3, spd: 1700 }), mg()] },
    heavy: { name: 'Carro pesante', nick: 'Bisonte', cat: 'COR', cost: 185, hp: 12, armor: 3, kind: 'veh', speed: 11.5, road: 18, vis: 3000, ht: 2.4, stealth: 1,
      txt: 'Quasi invulnerabile di fronte. Colpiscilo ai fianchi o dall\'alto.',
      w: [wp('Cannone pesante', 'gun', { r: 1700, cd: 6, acc: .68, dmg: 2.6, blast: 22, pen: 3, ap: 6.5, sup: 32, ammo: 36, sc: 4, spd: 1700 }), mg()] },
    mort: { name: 'Mortaio', nick: 'Rospo', cat: 'ART', cost: 60, hp: 6, armor: 1, kind: 'veh', speed: 10, road: 18, vis: 1500, ht: 2.2, stealth: 1,
      txt: 'Tiro indiretto fino a 7 km e cortine fumogene. Le bombe restano in volo decine di secondi.',
      w: [wp('Mortaio', 'shell', { ind: true, r: 7200, min: 300, cd: 3.5, dmg: 2.4, pen: 1, ap: 1.2, blast: 40, disp: 60, aim: 4, sup: 30, ammo: 36, sc: 3, still: true, spd: 150 })] },
    how: { name: 'Obice', nick: 'Tuono', cat: 'ART', cost: 130, hp: 8, armor: 1, kind: 'veh', speed: 10.5, road: 16.5, vis: 1500, ht: 3.2, stealth: 1,
      txt: 'Copre tutta la mappa. Lento a puntare, devastante.',
      w: [wp('Obice', 'shell', { ind: true, r: 30000, min: 2000, cd: 7, dmg: 4.5, pen: 2, ap: 3, blast: 60, disp: 150, aim: 7, sup: 45, ammo: 24, sc: 8, still: true, spd: 330 })] },
    mlrs: { name: 'Lanciarazzi', nick: 'Grandine', cat: 'ART', cost: 150, hp: 6, armor: 1, kind: 'veh', speed: 9.5, road: 18, vis: 1500, ht: 2.8, stealth: 1,
      txt: 'Una salva di dodici razzi satura un\'area larga, ovunque sulla mappa. Poi ricarica per minuti.',
      w: [wp('Razzi', 'rocket', { ind: true, salvo: 12, burst: 1.5, r: 30000, min: 2000, cd: 240, dmg: 3, pen: 1, ap: 1.6, blast: 50, disp: 280, aim: 8, sup: 40, ammo: 24, sc: 9, still: true, spd: 400 })] },
    aa: { name: 'Contraerea', nick: 'Istrice', cat: 'CA', cost: 80, hp: 8, armor: 1, kind: 'veh', speed: 10.5, road: 18, vis: 2500, airVis: 8000, ht: 3.3, stealth: 1,
      txt: 'Il radar scopre gli aerei da lontano; i cannoni li abbattono entro 4 km. Utile anche contro la fanteria.',
      w: [wp('Cannoni binati', 'auto', { r: 1800, aaR: 4000, cd: .25, acc: .5, dmg: .35, pen: 1, ap: .7, sup: 4, aa: 1, aaDmg: 1, spd: 1175 })] },
    heli: { name: 'Elicottero', nick: 'Gufo', cat: 'ELI', cost: 150, hp: 7, armor: 0, kind: 'air', speed: 50, vis: 3500, ht: 40, stealth: 1,
      txt: 'Vola sopra tutto e caccia i carri da 4 km. Fragile contro la contraerea.',
      w: [wp('Missili', 'msl', { r: 2800, min: 500, cd: 9, acc: .7, pen: 3, ap: 6, sup: 30, ammo: 8, sc: 12, spd: 400, hardOnly: true }),
        wp('Cannoncino', 'auto', { r: 1800, cd: .35, acc: .4, dmg: .4, pen: 1, ap: .8, sup: 4, aa: 1, aaDmg: .5, spd: 850 })] },
    jet: { name: 'Cacciabombardiere', nick: 'Poiana', cat: '', cost: 90, hp: 6, armor: 0, kind: 'air', speed: 190, vis: 0, ht: 200, stealth: 1, jet: true, w: [] },
    // ---- ostacoli, mine, fuoco ----
    mnl: { name: 'Posamine', nick: 'Semina', cat: 'LOG', cost: 70, hp: 6, armor: 0, kind: 'veh', speed: 8, road: 20, vis: 1200, ht: 3, stealth: 1, miner: 90,
      txt: 'Posa una fascia di mine anticarro lungo il tracciato che disegni (fino a 300 m, larga 30). I tuoi reparti conoscono i varchi; il nemico le scopre saltandoci sopra, oppure con esploratori e genio. Si ricarica dai rifornimenti.', w: [] },
    obs: { name: 'Genio ostacoli', nick: 'Barriera', cat: 'LOG', cost: 55, hp: 6, armor: 0, kind: 'veh', speed: 8, road: 20, vis: 1200, ht: 3.2, stealth: 1, layer: 80,
      txt: 'Posa lungo un tracciato i denti di drago (fermano i mezzi, non la fanteria) oppure il filo spinato (ferma la fanteria; i mezzi lo schiacciano passando).', w: [] },
    mcl: { name: 'Sminatore', nick: 'Vomere', cat: 'LOG', cost: 85, hp: 11, armor: 2, kind: 'veh', speed: 8, road: 14, vis: 1500, ht: 2.8, stealth: 1, mcl: true, clr: true,
      txt: 'Carro del genio con il vomere: le mine non lo fermano, le fa brillare e apre un varco largo 30 m dove passa. «Bonifica» ripulisce un\'area. Toglie anche denti di drago, filo spinato e macerie.', w: [mg(600)] },
    tos: { name: 'Lanciafiamme pesante', nick: 'Fornace', cat: 'ART', cost: 190, hp: 10, armor: 2, kind: 'veh', speed: 10, road: 16, vis: 1500, ht: 3.2, stealth: 1,
      txt: 'Ventiquattro razzi termobarici su scafo di carro: bruciano un\'area larga 300 m fino a 6 km. Devastante contro fanteria, trincee e paesi; poi ricarica per minuti. Se colpito carico, salta in aria.',
      w: [wp('Razzi termobarici', 'rocket', { ind: true, salvo: 24, burst: .35, r: 6000, min: 400, cd: 300, dmg: 5, pen: 1, ap: 2.2, blast: 46, disp: 150, aim: 9, sup: 70, ammo: 24, sc: 14, still: true, spd: 300, burn: [26, 16] })] },
    // ---- genio e logistica ----
    eng: { name: 'Genio sgombero', nick: 'Ruspa', cat: 'LOG', cost: 60, hp: 10, armor: 1, kind: 'veh', speed: 9, road: 16, vis: 1500, ht: 2.8, stealth: 1, clr: true,
      txt: 'Mezzo corazzato del genio con la lama: passa sulle macerie e le spinge via, riaprendo strade e passaggi ai mezzi. Da solo sgombera ciò che ha attorno e le strade bloccate vicine; con «Sgombera qui» libera un\'area.', w: [mg(600)] },
    dig: { name: 'Escavatore', nick: 'Talpa', cat: 'LOG', cost: 55, hp: 7, armor: 0, kind: 'veh', speed: 8, road: 15, vis: 1200, ht: 3.2, stealth: 1, digger: true,
      txt: 'Scava trincee profonde lungo il tracciato che disegni (fino a 400 m) e costruisce bunker fortificati. In trincea la fanteria è molto più protetta; il bunker tiene il caposaldo, custodisce i rifornimenti e si può presidiare.', w: [] },
    brg: { name: 'Pontieri', nick: 'Ponte', cat: 'LOG', cost: 75, hp: 8, armor: 0, kind: 'veh', speed: 8, road: 15, vis: 1200, ht: 3.5, stealth: 1, bridger: true, pont: 260,
      txt: 'Autocarro dei pontieri con gli elementi galleggianti. Con «Getta ponte» va alla riva e in uno o due minuti monta un ponte militare sull\'acqua, fino a 220 m: ci passano fanti e mezzi. Scavalca anche la campata caduta di un ponte. Il ponte militare si può distruggere; camion e depositi ridanno il materiale.', w: [] },
    dep: { name: 'Deposito munizioni', nick: 'Deposito', cat: 'LOG', cost: 0, hp: 14, armor: 0, kind: 'veh', speed: 0, road: 0, vis: 1500, ht: 3, stealth: 1, depot: true, stock: 3000,
      txt: 'Munizioni e ricambi nelle retrovie: i camion dei rifornimenti ci tornano da soli a riempirsi e chi gli sta accanto si rifornisce. Se colpito salta in aria. Due per partita, solo nelle tue retrovie.', w: [] },
    // ---- altre pedine ----
    snp: { name: 'Tiratori scelti', nick: 'Tiratori', cat: 'FAN', cost: 45, hp: 2, armor: 0, kind: 'inf', speed: 1.8, vis: 1600, ht: 1.2, optics: .6, stealth: .3,
      txt: 'Una coppia di tiratori: colpisce i fanti fino a un chilometro e si fa vedere pochissimo. Inchioda le squadre nemiche.',
      w: [wp('Fucile di precisione', 'mg', { r: 1000, cd: 4.5, acc: .6, dmg: .9, sup: 16, softOnly: true, spd: 850, snp: true })] },
    mpd: { name: 'Missili spalla', nick: 'Spalla', cat: 'CA', cost: 50, hp: 4, armor: 0, kind: 'inf', speed: 1.8, vis: 1600, ht: 1.4, stealth: .4,
      txt: 'Fanti con missili antiaerei a spalla: elicotteri e aerei fino a 5 km, e da vicino anche qualche missile da crociera.',
      w: [wp('Missile antiaereo', 'sam', { r: 0, aa: 1, aaR: 4800, aaDmg: 5, cd: 10, acc: .55, ammo: 6, sc: 10, spd: 650 }),
        wp('Fucili', 'mg', { r: 450, cd: .5, acc: .38, dmg: .25, sup: 3, softOnly: true, spd: 900 })], icpt: { cm: .22, r: 2500, prot: 1200, react: 3, cd: 10, wi: 0 } },
    apc: { name: 'Trasporto truppe', nick: 'Ruota', cat: 'COR', cost: 55, hp: 7, armor: 1, kind: 'veh', speed: 12, road: 25, vis: 2400, ht: 2.6, stealth: 1,
      txt: 'Su ruote: veloce su strada, mitragliatrice pesante o cannoncino. La corazza ferma solo i colpi leggeri.',
      w: [wp('Arma di torretta', 'auto', { r: 1200, cd: .3, acc: .38, dmg: .32, pen: 1, ap: .55, sup: 3.5, aa: 1, aaR: 1500, aaDmg: .35, spd: 950 })] },
    lt: { name: 'Carro leggero', nick: 'Lince', cat: 'COR', cost: 85, hp: 8, armor: 1, kind: 'veh', speed: 12.5, road: 19, vis: 2600, ht: 2.3, stealth: 1,
      txt: 'Un cannone da carro su uno scafo leggero: rapido e bravo contro blindati e postazioni, ma un carro vero lo buca da ogni lato.',
      w: [wp('Cannone', 'gun', { r: 1400, cd: 5, acc: .6, dmg: 2, blast: 18, pen: 2, ap: 4.4, sup: 26, ammo: 40, sc: 3, spd: 1650 }), mg()] },
    atv: { name: 'Cacciacarri', nick: 'Falco', cat: 'COR', cost: 95, hp: 7, armor: 1, kind: 'veh', speed: 11, road: 22, vis: 3000, ht: 2.6, stealth: 1,
      txt: 'Lanciamissili controcarro su blindato, con ottiche ottime: colpisce i carri a 4-6 km, se li vede. Tira da fermo.',
      w: [wp('Missili', 'msl', { r: 4000, min: 200, cd: 9, acc: .75, pen: 3, ap: 7, sup: 32, ammo: 12, sc: 12, still: true, spd: 300, hardOnly: true, guide: true }), mg()] },
    rad: { name: 'Radar controbatteria', nick: 'Orecchio', cat: 'ESP', cost: 90, hp: 5, armor: 0, kind: 'veh', speed: 9, road: 22, vis: 1200, ht: 3.6, stealth: 1, radar: 20000,
      txt: 'Da fermo scopre in volo granate, razzi e missili nemici e calcola da dove sono partiti: le postazioni compaiono sulla mappa, la contraerea li intercetta prima e meglio. Acceso, però, si fa localizzare.', w: [] },
    cram: { name: 'Difesa ravvicinata', nick: 'Scudo', cat: 'CA', cost: 110, hp: 7, armor: 1, kind: 'veh', speed: 10, road: 20, vis: 2400, airVis: 12000, ht: 3.3, stealth: 1,
      txt: 'Cannoni a raffica e piccoli missili guidati dal radar: abbattono in volo granate, razzi e missili da crociera diretti entro 1,5 km, ed elicotteri fino a 4 km. Non ferma i balistici.',
      w: [wp('Cannone a raffica', 'auto', { r: 1500, aaR: 4000, cd: .2, acc: .55, dmg: .3, pen: 1, ap: .6, sup: 3, aa: 1, aaDmg: 1.2, spd: 1100 })],
      icpt: { shell: .42, rocket: .5, cm: .72, r: 4000, prot: 1500, react: 2, cd: 1.4, iam: 30, isc: 4 } },
    sam: { name: 'Missili contraerei', nick: 'Arco', cat: 'CA', cost: 140, hp: 6, armor: 0, kind: 'veh', speed: 9.5, road: 20, vis: 1500, airVis: 40000, ht: 3.6, stealth: 1,
      txt: 'Missili guidati dal radar: abbattono aerei ed elicotteri su tutta la mappa (se il rilievo non li nasconde), missili da crociera e razzi. Contro i balistici poco.',
      w: [wp('Missili', 'sam', { r: 0, aa: 1, aaR: 25000, aaDmg: 7, cd: 6, acc: .8, ammo: 8, sc: 14, spd: 1000 })], icpt: { rocket: .4, cm: .8, bm: .22, r: 20000, prot: 5000, react: 4, cd: 4, wi: 0 } },
    abm: { name: 'Difesa antimissile', nick: 'Egida', cat: 'CA', cost: 220, hp: 6, armor: 0, kind: 'veh', speed: 9, road: 18, vis: 1500, airVis: 80000, ht: 3.5, stealth: 1,
      txt: 'Intercettori contro missili balistici e da crociera, e caccia nemici da lontano. Pochi missili e costosi: si ricaricano dai rifornimenti. Contro i missili strategici ipersonici serve fortuna.',
      w: [wp('Intercettori', 'sam', { r: 0, aa: 1, aaR: 40000, aaDmg: 9, cd: 8, acc: .85, ammo: 8, sc: 30, spd: 1500, jetOnly: true })], icpt: { bm: .78, cm: .85, hgv: .12, rocket: .3, r: 40000, prot: 9000, react: 5, cd: 3, wi: 0 } },
    tbm: { name: 'Missile balistico', nick: 'Saetta', cat: 'ART', cost: 240, hp: 6, armor: 0, kind: 'veh', speed: 9, road: 19, vis: 1500, ht: 3.2, stealth: 1,
      txt: 'Lanciatore con due missili balistici da mezza tonnellata, precisi a pochi metri: sale altissimo e ricade quasi in verticale. Lo ferma solo la difesa antimissile. Tempo di volo accorciato per il gioco.',
      w: [wp('Missile balistico', 'bm', { ind: true, salvo: 1, r: 30000, min: 1500, cd: 45, dmg: 7, pen: 2, ap: 6, blast: 110, disp: 10, aim: 20, sup: 80, ammo: 2, sc: 60, still: true, spd: 1200 })] },
    cru: { name: 'Missile da crociera', nick: 'Rondine', cat: 'ART', cost: 200, hp: 6, armor: 0, kind: 'veh', speed: 9, road: 19, vis: 1500, ht: 3.1, stealth: 1,
      txt: 'Lanciatore di missili da crociera: volano bassi e lenti seguendo il terreno, il radar li vede tardi. Li abbatte anche la difesa ravvicinata.',
      w: [wp('Missile da crociera', 'cm', { ind: true, salvo: 1, r: 30000, min: 1000, cd: 30, dmg: 6, pen: 2, ap: 5.5, blast: 95, disp: 6, aim: 15, sup: 70, ammo: 2, sc: 50, still: true, spd: 240 })] },
    irbm: { name: 'Missile strategico', nick: 'Meteora', cat: 'ART', cost: 520, hp: 6, armor: 0, kind: 'veh', speed: 8, road: 16, vis: 1500, ht: 4, stealth: 1,
      txt: 'Un solo missile a raggio intermedio: rientra dallo spazio a velocità ipersonica, quasi impossibile da intercettare, e devasta un\'area larga. Uno per partita.',
      w: [wp('Missile strategico', 'hgv', { ind: true, salvo: 1, r: 30000, min: 2500, cd: 60, dmg: 9, pen: 3, ap: 9, blast: 140, disp: 0, aim: 35, sup: 95, ammo: 1, sc: 9999, still: true, spd: 2500, mirv: 1, sub: 1 })] }
  };
  for (const k in G.UNITS) G.UNITS[k].id = k;
  // Sensori. opt = a che distanza si scorge di giorno un carro allo scoperto (m); th = visore termico (vede di notte e nella foschia);
  // sig = quanto si fa notare la pedina stessa (una squadra a terra poco, un obice tanto).
  const SENS = { cmd: [1400, 1, .8], sup: [800, 0, .9], med: [800, 0, .85], inf: [1200, 0, .35], at: [1500, 1, .3], rec: [2600, 1, .5], ifv: [1300, 1, .85],
    tank: [1400, 1, .9], heavy: [1500, 1, 1], mort: [900, 0, .8], how: [900, 0, 1], mlrs: [900, 0, 1], aa: [1300, 1, .95], heli: [2400, 1, 1], jet: [0, 0, 1],
    snp: [1600, 1, .2], mpd: [1200, 0, .35], apc: [1100, 1, .8], lt: [1400, 1, .8], atv: [2300, 1, .85], rad: [700, 0, 1], cram: [1000, 1, .95], sam: [900, 0, 1], abm: [800, 0, 1],
    tbm: [700, 0, 1], cru: [700, 0, 1], irbm: [700, 0, 1.1], eng: [900, 0, 1], dig: [700, 0, 1], brg: [700, 0, 1], dep: [600, 0, 1.2], mnl: [700, 0, 1], obs: [700, 0, 1], mcl: [900, 0, 1], tos: [900, 0, 1] };
  // Serbatoio: quanta strada fa ogni mezzo con un pieno (m; fuori strada consuma il 40% in più). Autonomie accorciate per il gioco:
  // dal vero sono centinaia di chilometri. Gli elicotteri contano i secondi di volo.
  const FUEL = { cmd: 22, sup: 30, med: 24, rec: 32, ifv: 18, tank: 14, heavy: 12, mort: 20, how: 16, mlrs: 18, aa: 18, apc: 26, lt: 18, atv: 24, rad: 26, cram: 22, sam: 26, abm: 24,
    tbm: 22, cru: 22, irbm: 16, eng: 14, dig: 20, brg: 22, mnl: 22, obs: 24, mcl: 12, tos: 12 };
  for (const k in FUEL) G.UNITS[k].fuel = FUEL[k] * 1000; G.UNITS.heli.fuel = 420;
  // Munizioni a bordo: chi salta in aria quando viene distrutto (la torretta vola via), chi brucia, chi porta carburante.
  for (const k of ['tank', 'heavy', 'lt', 'ifv', 'how', 'mlrs', 'tos', 'tbm', 'cru', 'irbm', 'atv', 'aa', 'cram', 'mort', 'sam', 'abm', 'mnl']) G.UNITS[k].mag = true;
  // Tipi di colpo che la contraerea può intercettare in volo.
  G.ICPT = { shell: 'granata', rocket: 'razzo', bm: 'missile balistico', cm: 'missile da crociera', hgv: 'missile strategico' };
  // Tempo di volo (s) di un colpo a tiro curvo o di un missile: le granate in proporzione alla velocità media, i balistici salgono e ricadono,
  // i missili da crociera volano bassi e lenti, gli strategici arrivano dallo spazio. Tempi accorciati per il gioco.
  G.flightTime = (w, d) => w.kind === 'bm' ? 18 + d / w.spd : w.kind === 'cm' ? 5 + d / w.spd : w.kind === 'hgv' ? 22 + d / w.spd : (w.kind === 'rocket' ? .8 : 1.2) + d / w.spd;
  for (const k in SENS) { const u = G.UNITS[k]; u.opt = SENS[k][0]; u.th = !!SENS[k][1]; u.sig = SENS[k][2]; }
  G.BOMB = wp('Bombe', 'bomb', { dmg: 5, pen: 2, ap: 5, blast: 90, sup: 60, ind: true });
  G.ROCKETS = wp('Razzi', 'rocket', { dmg: 2.2, pen: 2, ap: 3.6, blast: 18, sup: 35, ind: true, spd: 620 });
  G.BB = wp('Antibunker', 'bomb', { dmg: 4, pen: 3, ap: 6, blast: 40, sup: 50, ind: true, bb: 4 });
  G.DEPBOOM = wp('Deposito', 'shell', { dmg: 5, pen: 2, ap: 4, blast: 75, sup: 70, ind: true });
  G.NAP = wp('Napalm', 'bomb', { dmg: 2.6, pen: 1, ap: 1.2, blast: 30, sup: 70, ind: true, burn: [34, 42] });
  G.FUELBOOM = wp('Carburante', 'shell', { dmg: 3, pen: 1, ap: 2, blast: 30, sup: 50, ind: true, burn: [16, 22] });
  G.SECB = wp('Esplosione secondaria', 'shell', { dmg: 1.1, pen: 0, ap: 0, blast: 13, sup: 24, ind: true, nofx: true });
  G.COOK = wp('Munizioni', 'shell', { dmg: 1.8, pen: 0, ap: 0, blast: 16, sup: 30, ind: true });
  G.STRIKES = [['bomb', 'Bombe', 'Quattro bombe pesanti: abbattono edifici e mezzi in un punto.'], ['rocket', 'Razzi', 'Una passata di razzi lungo una striscia: meglio contro colonne di mezzi.'], ['bb', 'Antibunker', 'Due bombe perforanti: sfondano bunker e cantine.'],
    ['nap', 'Napalm', 'Quattro contenitori incendiari lungo una striscia di 200 m: il fuoco brucia per 40 secondi, stana trincee e boschi.']];

  // Schieramenti (come i mazzi di WARNO). Ogni nazione ha i suoi schieramenti preimpostati, ciascuno con le sue pedine: quelle che
  // non elenca non le ha. Lo schieramento personalizzato sceglie tra tutte le pedine della nazione. Il limite è in punti: ogni pedina
  // messa nello schieramento ne consuma il costo, fino a G.DECK_PTS. In battaglia le pedine si chiamano poi con i punti di rinforzo.
  G.DECK_PTS = 16000;
  G.DECK_MAX = { cmd: 10, sup: 16, med: 8, inf: 40, at: 20, rec: 16, ifv: 28, tank: 30, heavy: 18, mort: 12, how: 16, mlrs: 10, aa: 12, heli: 18, snp: 12, mpd: 12, apc: 28, lt: 16, atv: 12,
    rad: 3, cram: 5, sam: 4, abm: 2, tbm: 4, cru: 4, irbm: 1, eng: 4, dig: 4, brg: 4, dep: 2, mnl: 4, obs: 4, mcl: 4, tos: 5 };
  const BASE = { cmd: 8, sup: 10, med: 5, rec: 8, eng: 2, dig: 3, brg: 2, dep: 2 };
  const TPL = {
    cor: Object.assign({}, BASE, { inf: 14, at: 6, ifv: 16, tank: 18, heavy: 14, mort: 4, how: 8, mlrs: 2, aa: 6, heli: 3, mpd: 2, rad: 1, cram: 2, sam: 1, abm: 1, tbm: 1, cru: 1, mcl: 3, mnl: 1, obs: 1 }),
    mec: Object.assign({}, BASE, { inf: 26, at: 10, snp: 4, mpd: 4, ifv: 22, tank: 10, heavy: 4, atv: 4, mort: 8, how: 6, mlrs: 4, aa: 8, heli: 4, rad: 2, cram: 3, sam: 2, abm: 1, tbm: 2, cru: 2, irbm: 1, mcl: 2, mnl: 2, obs: 2 }),
    mot: Object.assign({}, BASE, { rec: 12, inf: 34, at: 14, snp: 6, mpd: 6, apc: 24, lt: 12, atv: 10, mort: 10, how: 4, aa: 6, heli: 4, rad: 2, cram: 2, sam: 1, cru: 2, mcl: 1, mnl: 2, obs: 3 }),
    aer: Object.assign({}, BASE, { rec: 10, inf: 36, at: 18, snp: 10, mpd: 10, apc: 6, lt: 8, mort: 10, how: 3, aa: 6, heli: 16, rad: 1, cram: 2, sam: 2, cru: 2, mnl: 1, obs: 2 }),
    art: Object.assign({}, BASE, { cmd: 6, sup: 14, rec: 10, inf: 14, at: 6, ifv: 8, tank: 6, mort: 8, how: 14, mlrs: 8, aa: 6, rad: 3, cram: 4, sam: 3, abm: 2, tbm: 4, cru: 4, irbm: 1, mnl: 2, obs: 2 })
  };
  const DK = [
    [['cor', 'Corazzato pesante', 'Abrams e Leopard 2 in massa con i Bradley; poca fanteria, niente mezzi su ruote.', 6, {}],
      ['mec', 'Meccanizzato', 'Equilibrato: fanteria sui Bradley, carri, artiglieria e tutte le difese.', 9, {}],
      ['mot', 'Stryker', 'Brigata su ruote: Stryker, M10 Booker, cacciacarri TOW. Veloce su strada, nessun carro pesante.', 10, {}],
      ['aer', 'Aeromobile', 'Fanteria leggera, Apache, Stinger e molta aviazione. Pochi mezzi.', 18, {}],
      ['art', 'Artiglieria e missili', 'PzH 2000, M270, PrSM, Tomahawk e Dark Eagle, protetti da Patriot e Skynex. Poche truppe di linea.', 8, {}]],
    [['cor', 'Corazzato', 'T-90M e T-72B3 in massa con i BMP-3 e i TOS-1A.', 6, { tank: 22, heavy: 16, tos: 2 }],
      ['mec', 'Motostrelki', 'Fucilieri motorizzati su BMP-3 e BTR-82A, Kornet, Grad e Tunguska.', 9, { apc: 10, ifv: 16, tos: 1 }],
      ['mot', 'BTR', 'Brigata su ruote: BTR-82A, Sprut, Khrizantema. Tanta fanteria.', 10, {}],
      ['aer', 'Aviotrasportato', 'Paracadutisti: Sprut-SDM1, Ka-52, Verba e tiratori scelti.', 14, { lt: 12, heli: 14 }],
      ['art', 'Artiglieria e razzi', 'Msta-S, Grad, TOS-1A, Iskander e Oreshnik, coperti da S-400 e Pantsir.', 8, { mlrs: 10, tos: 4 }]],
    [['cor', 'Corazzato pesante', 'Type 99A e Type 96A con gli ZBD-04A.', 6, {}],
      ['mec', 'Combinato medio', 'Brigata media: ZBL-08 su ruote, ZTQ-15, cacciacarri AFT-10 e fanteria.', 9, { apc: 12, ifv: 12, lt: 6 }],
      ['mot', 'Leggero su ruote', 'ZBL-08, Mengshi e tanta fanteria: rapido sulle strade.', 10, {}],
      ['aer', 'Assalto aereo', 'Z-10, fanteria leggera e QW-2.', 16, {}],
      ['art', 'Forza missilistica', 'PLZ-05, PHL-03, DF-12, CJ-10 e DF-17, coperti da HQ-9B e LD-2000.', 8, {}]]
  ];
  G.GROUPS = [{ id: 'cor', name: 'Corazzato', a: TPL.cor, strikes: 6 }, { id: 'mec', name: 'Meccanizzato', a: TPL.mec, strikes: 9 }, { id: 'aer', name: 'Aeromobile', a: TPL.aer, strikes: 16 }]; // vecchi nomi, per le prove

  // Mappe. Niente specchio tra i due lati: ogni mappa nasce dal suo seme e dal suo carattere.
  // water: fiumi ('river' da un bordo all'altro, 'trib' affluente che entra in un fiume) e laghi; a/b = [bordo n/s/w/e, frazione]
  // oppure ['p', fx, fy] per un punto interno. forest = copertura di bosco, wild = quanto i boschi si raccolgono in grandi foreste,
  // hills = quanto è mosso il terreno. L'ultima mappa (rand) tira tutto a sorte da un seme nuovo a ogni partita.
  G.MAPS = [
    { name: 'Guado del Corvo', desc: 'Un grande fiume serpeggia da nord a sud e riceve un affluente: pochi ponti, tutti contesi.', seed: 4117, env: 1, forest: .17, wild: .55, hills: .8,
      water: [{ k: 'river', a: ['n', .57], b: ['s', .42], w: 64, mz: 1.15 }, { k: 'trib', to: 0, at: .42, a: ['e', .16], w: 38 }, { k: 'lake', r: 210 }],
      cities: 1, towns: 5, villages: 12, hamlets: 10, cityOnWater: true },
    { name: 'Colline di Sale', desc: 'Niente fiumi: colline, grandi foreste e radure. Terreno da imboscate e da colpi di mano.', seed: 902, env: 0, forest: .36, wild: .95, hills: 1.5,
      water: [{ k: 'lake', r: 250 }, { k: 'lake', r: 160 }],
      cities: 0, towns: 6, villages: 13, hamlets: 12 },
    { name: 'Bivio Nebbia', desc: 'Una città a un grande incrocio, tra i laghi e una pianura aperta: fronte largo e fianchi scoperti.', seed: 77031, env: 2, forest: .13, wild: .7, hills: .45,
      water: [{ k: 'lake', x: .4, y: .27, r: 500 }, { k: 'lake', x: .62, y: .8, r: 360 }, { k: 'river', a: ['p', .42, .33], b: ['p', .6, .76], w: 40, mz: .7 }, { k: 'lake', r: 180 }],
      cities: 1, towns: 5, villages: 13, hamlets: 11 },
    { name: 'Terra ignota', desc: 'Una mappa nuova a ogni partita: fiumi, laghi, boschi e cittadine tirati a sorte. Toccala di nuovo per cambiarla.', seed: (Math.random() * 2147483647) | 0, rand: true }
  ];
  // Schieramenti. n = nomi; ph = dati fisici veri di ogni mezzo: [lunghezza scafo, larghezza, altezza (m), km/h su strada,
  // km/h fuori strada]; wo = ritocchi alle armi dove i mezzi veri differiscono (gittata utile, velocità del colpo, cadenza).
  // Costi, corazze e danni restano valori di gioco, uguali per tutti salvo i ritocchi in mod.
  G.FACTIONS = [
    { id: 'nato', name: 'NATO', desc: 'Ottiche e precisione migliori. Pedine più care.', mod: { cost: 1.08, vis: 1.1, acc: 1.06 },
      n: { cmd: ['Comando', 'M577'], sup: ['Rifornimenti', 'HEMTT'], med: ['Sanitari', 'M113 AMEV'], inf: ['Fucilieri', 'Fucilieri'], at: ['Controcarro', 'Javelin'], rec: ['Esploratori', 'Fennek'],
        ifv: ['Blindato', 'Bradley'], tank: ['Carro medio', 'Leopard 2'], heavy: ['Carro pesante', 'Abrams'], mort: ['Mortaio', 'M1064'], how: ['Obice', 'PzH 2000'], mlrs: ['Lanciarazzi', 'M270'],
        aa: ['Contraerea', 'Gepard'], heli: ['Elicottero', 'Apache'], jet: ['Cacciabombardiere', 'A-10'],
        snp: ['Tiratori scelti', 'Tiratori'], mpd: ['Missili spalla', 'Stinger'], apc: ['Trasporto truppe', 'Stryker'], lt: ['Carro leggero', 'M10 Booker'], atv: ['Cacciacarri', 'M1134 TOW'],
        rad: ['Radar controbatteria', 'AN/TPQ-53'], cram: ['Difesa ravvicinata', 'Skynex'], sam: ['Missili contraerei', 'IRIS-T SLM'], abm: ['Difesa antimissile', 'Patriot PAC-3'],
        tbm: ['Missile balistico', 'HIMARS PrSM'], cru: ['Missile da crociera', 'Typhon Tomahawk'], irbm: ['Missile strategico', 'Dark Eagle'],
        eng: ['Genio sgombero', 'M9 ACE'], dig: ['Escavatore', 'HMEE'], brg: ['Pontieri', 'M1977 CBT'], dep: ['Deposito munizioni', 'Deposito'],
        mnl: ['Posamine', 'M136 Volcano'], obs: ['Genio ostacoli', 'HEMTT genio'], mcl: ['Sminatore', 'M1150 ABV'] },
      ph: { cmd: [4.86, 2.69, 2.68, 64, 35], sup: [10.2, 2.44, 3.2, 88, 30], med: [4.86, 2.69, 2.5, 64, 35], rec: [5.71, 2.55, 1.79, 112, 45], ifv: [6.55, 3.28, 2.98, 61, 40],
        tank: [7.72, 3.75, 3.0, 68, 45], heavy: [7.93, 3.66, 2.44, 67, 40], mort: [4.86, 2.69, 2.2, 64, 35], how: [7.87, 3.58, 3.46, 60, 40], mlrs: [6.85, 2.97, 2.59, 64, 38],
        aa: [6.85, 3.27, 3.29, 65, 40], heli: [14.97, 14.63, 3.87, 180, 180], jet: [16.26, 17.53, 4.47, 560, 560],
        apc: [6.95, 2.72, 2.64, 97, 50], lt: [8.1, 3.7, 2.9, 64, 40], atv: [6.95, 2.72, 3.1, 97, 50], rad: [10.2, 2.5, 3.6, 88, 30], cram: [6.95, 2.72, 3.5, 97, 50], sam: [10.2, 2.5, 3.6, 88, 30],
        abm: [12.0, 2.6, 3.5, 88, 30], tbm: [7.0, 2.4, 3.2, 85, 35], cru: [12.5, 2.6, 3.4, 85, 30], irbm: [18.0, 3.0, 3.9, 70, 25], eng: [6.25, 3.2, 2.7, 48, 30], dig: [6.0, 2.5, 3.4, 90, 30], brg: [10.2, 2.5, 3.6, 88, 30],
        mnl: [10.2, 2.5, 3.2, 88, 30], obs: [10.2, 2.5, 3.3, 88, 30], mcl: [12.0, 3.66, 2.9, 67, 35] },
      wo: { at: [{ r: 2000, spd: 160 }], tank: [{ spd: 1750 }], heavy: [{ spd: 1555 }], mlrs: [{ burst: 3 }], heli: [{ spd: 425 }, { spd: 805 }],
        apc: [{ n: 'Mitragliatrice pesante', r: 1100, dmg: .28, ap: .4, aaR: 1300 }], atv: [{ r: 3750, spd: 280 }], cru: [{ ammo: 4 }], irbm: [{ blast: 130, ap: 10, dmg: 10 }] } },
    { id: 'rus', name: 'Russia', desc: 'Pedine meno care e artiglieria più rapida. Ottiche peggiori.', mod: { cost: .92, vis: .94, artCd: .85 },
      n: { cmd: ['Comando', 'BMP-1KSh'], sup: ['Rifornimenti', 'Ural'], med: ['Sanitari', 'MT-LB'], inf: ['Fucilieri', 'Motostrelki'], at: ['Controcarro', 'Kornet'], rec: ['Esploratori', 'BRDM-2'],
        ifv: ['Blindato', 'BMP-3'], tank: ['Carro medio', 'T-72B3'], heavy: ['Carro pesante', 'T-90M'], mort: ['Mortaio', 'Nona-S'], how: ['Obice', 'Msta-S'], mlrs: ['Lanciarazzi', 'Grad'],
        aa: ['Contraerea', 'Tunguska'], heli: ['Elicottero', 'Ka-52'], jet: ['Cacciabombardiere', 'Su-25'],
        snp: ['Tiratori scelti', 'Tiratori'], mpd: ['Missili spalla', 'Verba'], apc: ['Trasporto truppe', 'BTR-82A'], lt: ['Carro leggero', 'Sprut-SDM1'], atv: ['Cacciacarri', 'Khrizantema-S'],
        rad: ['Radar controbatteria', 'Zoopark-1M'], cram: ['Difesa ravvicinata', 'Pantsir-S1'], sam: ['Missili contraerei', 'Buk-M3'], abm: ['Difesa antimissile', 'S-400'],
        tbm: ['Missile balistico', 'Iskander-M'], cru: ['Missile da crociera', 'Iskander-K'], irbm: ['Missile strategico', 'Oreshnik'],
        eng: ['Genio sgombero', 'IMR-3M'], dig: ['Escavatore', 'MDK-3'], brg: ['Pontieri', 'PMP su KrAZ'], dep: ['Deposito munizioni', 'Deposito'],
        mnl: ['Posamine', 'GMZ-3'], obs: ['Genio ostacoli', 'Ural genio'], mcl: ['Sminatore', 'BMR-3MA'], tos: ['Lanciafiamme pesante', 'TOS-1A'] },
      ph: { cmd: [6.74, 2.94, 2.07, 65, 40], sup: [7.37, 2.5, 3.0, 85, 30], med: [6.45, 2.86, 1.87, 61, 38], rec: [5.75, 2.35, 2.31, 95, 40], ifv: [7.14, 3.2, 2.4, 70, 45],
        tank: [6.86, 3.59, 2.23, 60, 40], heavy: [6.86, 3.78, 2.22, 60, 42], mort: [6.02, 2.63, 2.3, 60, 38], how: [7.15, 3.38, 2.99, 60, 35], mlrs: [7.35, 2.4, 3.09, 75, 30],
        aa: [7.93, 3.24, 3.36, 65, 40], heli: [13.53, 14.5, 4.93, 180, 180], jet: [15.53, 14.36, 4.8, 750, 750],
        apc: [7.65, 2.9, 2.8, 80, 45], lt: [7.1, 3.15, 3.05, 70, 45], atv: [7.1, 3.15, 2.8, 70, 45], rad: [8.6, 2.5, 3.6, 70, 30], cram: [8.6, 2.5, 4.0, 80, 35], sam: [9.5, 3.25, 3.8, 65, 35],
        abm: [13.0, 3.0, 3.8, 60, 25], tbm: [13.1, 3.1, 3.3, 70, 40], cru: [13.1, 3.1, 3.3, 70, 40], irbm: [22.0, 3.4, 4.0, 60, 25], eng: [9.3, 3.5, 3.0, 60, 35], brg: [9.2, 2.75, 3.5, 70, 30], dig: [8.0, 3.2, 3.9, 60, 30],
        mnl: [8.6, 3.25, 2.7, 60, 35], obs: [7.4, 2.5, 3.1, 75, 30], mcl: [9.9, 3.8, 2.9, 60, 35], tos: [9.5, 3.6, 2.22, 60, 38] },
      wo: { at: [{ r: 2500, spd: 280, guide: true }], tank: [{ spd: 1700 }], heavy: [{ spd: 1700 }], mlrs: [{ burst: .5 }], heli: [{ spd: 600, guide: true }, { spd: 960, r: 2000 }],
        atv: [{ r: 6000, spd: 400 }], cram: [{ aaR: 4000 }], irbm: [{ mirv: 6, sub: 6, blast: 38, dmg: 4, ap: 6, pen: 3 }] } },
    { id: 'chn', name: 'Cina', desc: 'Carri più veloci e cannoncini a raffica più efficaci.', mod: { auto: 1.15 },
      n: { cmd: ['Comando', 'ZSD-89'], sup: ['Rifornimenti', 'SX2190'], med: ['Sanitari', 'ZSD-89 sanitario'], inf: ['Fucilieri', 'Fanteria EPL'], at: ['Controcarro', 'HJ-12'], rec: ['Esploratori', 'Mengshi'],
        ifv: ['Blindato', 'ZBD-04A'], tank: ['Carro medio', 'Type 96A'], heavy: ['Carro pesante', 'Type 99A'], mort: ['Mortaio', 'PLL-05'], how: ['Obice', 'PLZ-05'], mlrs: ['Lanciarazzi', 'PHL-03'],
        aa: ['Contraerea', 'PGZ-07'], heli: ['Elicottero', 'Z-10'], jet: ['Cacciabombardiere', 'JH-7A'],
        snp: ['Tiratori scelti', 'Tiratori'], mpd: ['Missili spalla', 'QW-2'], apc: ['Trasporto truppe', 'ZBL-08'], lt: ['Carro leggero', 'ZTQ-15'], atv: ['Cacciacarri', 'AFT-10'],
        rad: ['Radar controbatteria', 'SLC-2'], cram: ['Difesa ravvicinata', 'LD-2000'], sam: ['Missili contraerei', 'HQ-16'], abm: ['Difesa antimissile', 'HQ-9B'],
        tbm: ['Missile balistico', 'DF-12'], cru: ['Missile da crociera', 'CJ-10'], irbm: ['Missile strategico', 'DF-17'],
        eng: ['Genio sgombero', 'Genio EPL'], dig: ['Escavatore', 'Scavo EPL'], brg: ['Pontieri', 'Ponte a nastro EPL'], dep: ['Deposito munizioni', 'Deposito'],
        mnl: ['Posamine', 'Posamine EPL'], obs: ['Genio ostacoli', 'Ostacoli EPL'], mcl: ['Sminatore', 'GSL-130'] },
      ph: { cmd: [6.63, 3.06, 1.88, 66, 40], sup: [9.2, 2.5, 3.1, 85, 30], med: [6.63, 3.06, 2.3, 66, 40], rec: [4.7, 2.1, 1.97, 115, 45], ifv: [7.2, 3.2, 2.5, 70, 42],
        tank: [6.33, 3.45, 2.3, 65, 40], heavy: [7.3, 3.7, 2.35, 76, 50], mort: [6.7, 2.8, 2.9, 85, 40], how: [7.5, 3.38, 3.55, 60, 38], mlrs: [12.0, 3.0, 3.0, 60, 28],
        aa: [6.7, 3.2, 3.4, 55, 35], heli: [14.15, 13.0, 3.85, 180, 180], jet: [21.0, 12.8, 6.22, 900, 900],
        apc: [8.0, 3.0, 2.6, 100, 45], lt: [9.2, 3.3, 2.5, 70, 45], atv: [8.0, 3.0, 3.1, 100, 45], rad: [9.2, 2.5, 3.6, 85, 30], cram: [12.0, 3.0, 3.6, 85, 30], sam: [11.0, 2.8, 3.6, 80, 30],
        abm: [13.0, 3.0, 3.8, 70, 25], tbm: [12.0, 3.0, 3.3, 70, 35], cru: [12.0, 3.0, 3.4, 70, 35], irbm: [16.0, 3.0, 3.8, 60, 25], eng: [9.0, 3.4, 3.0, 55, 30], brg: [9.5, 2.6, 3.5, 75, 30], dig: [7.5, 3.0, 3.6, 60, 30],
        mnl: [9.0, 2.8, 3.0, 75, 30], obs: [9.0, 2.5, 3.2, 80, 30], mcl: [9.6, 3.4, 2.9, 60, 35] },
      wo: { at: [{ r: 2200, spd: 190 }], tank: [{ spd: 1740 }], heavy: [{ spd: 1780 }], mlrs: [{ burst: 3 }], heli: [{ spd: 340 }, { spd: 800 }],
        atv: [{ r: 5000, spd: 300, guide: false }], irbm: [{ blast: 135, ap: 9.5, dmg: 9.5 }] } }
  ];
  // Copia delle pedine con nomi, dati fisici e ritocchi di uno schieramento.
  G.facDefs = function (fi) {
    const F = G.FACTIONS[fi], m = F.mod, out = {};
    for (const k in G.UNITS) {
      if (!F.n[k]) continue;                                          // pedina che questa nazione non ha
      const b = G.UNITS[k], d = Object.assign({}, b, { name: F.n[k][0], nick: F.n[k][1], fac: fi });
      d.cost = Math.round(b.cost * (m.cost || 1) / 5) * 5; d.vis = Math.round(b.vis * (m.vis || 1)); d.opt = Math.round((b.opt || b.vis) * (m.vis || 1));
      const p = F.ph[k];
      if (p) { d.dim = [p[0], p[1], p[2]]; d.road = p[3] / 3.6; d.speed = p[4] / 3.6; d.ht = b.kind === 'air' ? b.ht : Math.max(1.6, p[2] - .2); }
      d.w = b.w.map((w, i) => {
        const c = Object.assign({}, w, F.wo[k] && F.wo[k][i]); if (m.acc) c.acc = w.acc * m.acc; if (m.artCd && w.ind) c.cd = w.cd * m.artCd;
        if (m.auto && w.kind === 'auto') { c.dmg *= m.auto; c.ap *= m.auto; c.aaDmg *= m.auto; }
        return c;
      });
      out[k] = d;
    }
    return out;
  };
  G.deckValue = function (fi, a) { const D = G.facDefs(fi); let v = 0; for (const k in a) if (D[k]) v += D[k].cost * a[k]; return v; };
  // Taglia uno schieramento al limite di punti (toglie una pedina alla volta dal tipo che pesa di più) e ai massimi per tipo.
  G.fitDeck = function (fi, a0) {
    const D = G.facDefs(fi), a = {}; for (const k in a0) if (D[k] && a0[k] > 0) a[k] = Math.min(a0[k] | 0, G.DECK_MAX[k] || 99);
    for (let n = 0; n < 400 && G.deckValue(fi, a) > G.DECK_PTS; n++) { let bk = null, bv = 0; for (const k in a) { const v = D[k].cost * a[k]; if (a[k] > (k === 'cmd' ? 4 : 1) && v > bv) { bv = v; bk = k; } } if (!bk) break; a[bk]--; }
    return a;
  };
  G.DECKS = DK.map((L, fi) => L.map(([id, name, desc, strikes, ov]) => ({ id, name, desc, strikes, ai: id !== 'art', a: G.fitDeck(fi, Object.assign({}, TPL[id], ov)) })));
  G.deckOf = (fi, id) => G.DECKS[fi].find(d => d.id === id) || G.DECKS[fi][1];
  G.MODES = [['zone', 'Punti', 'Tieni i capisaldi col Comando per accumulare punti, come in WARNO.'], ['conq', 'Conquista', 'Vince chi prende e tiene per 20 secondi tutti i capisaldi.'],
    ['dest', 'Distruzione', 'Vince chi distrugge tutte le pedine nemiche: niente rendita dai capisaldi, si combatte con ciò che si ha.'], ['kill', 'Logoramento', 'Fai punti distruggendo le pedine nemiche.']];
  G.TIMES = ['25 min', '40 min', '60 min', 'Senza limite'];
  G.LENS = ['Breve', 'Media', 'Lunga'];
  G.DIFFS = ['Recluta', 'Veterano', 'Generale'];
  // Codici terreno: 0 aperto, 1 bosco, 2 paese (corti, giardini, macerie), 3 acqua, 4 strada, 5 ponte, 6 edificio (non si attraversa).
  // 7 macerie: i mezzi non passano (tranne il genio con la lama), la fanteria sì, piano.
  // 8 denti di drago: fermano i mezzi, non i fanti. 9 filo spinato: ferma i fanti, i mezzi lo schiacciano passando.
  G.PCOST = { veh: [1, 2.5, 3, 0, .6, .6, 0, 0, 0, 1.3], inf: [1, 1.3, 1.1, 0, .95, .95, 0, 1.8, 1.15, 0], eng: [1, 2.5, 3, 0, .6, .6, 0, 2.6, 5, 1.3] };
  // Come si sceglie il percorso (la tabella sopra dice invece quanto si rallenta). I mezzi cercano la strada, asfaltata o sterrata, e
  // tagliano per i campi solo quando la strada non c'è o il giro sarebbe più di tre volte tanto; la fanteria preferisce boschi, case e siepi.
  G.WCOST = { veh: [1, 3.4, 3, 0, .3, .3, 0, 0, 0, 1.3], inf: [1, .92, .85, 0, 1.15, 1.1, 0, 1.4, 1.15, 0], eng: [1, 3.2, 3, 0, .3, .3, 0, 2.6, 5, 1.3] };
  G.TRACKED = { tank: 1, heavy: 1, lt: 1, ifv: 1, aa: 1, how: 1, eng: 1, mcl: 1, tos: 1 };   // cingolati; gli altri mezzi sono ruotati
  // La velocità di adesso (m/s): su asfalto quella vera del mezzo, sullo sterrato tre quarti, nei campi molto meno, soprattutto con le ruote.
  G.topSpeed = (u, tc, dirt) => {
    const d = u.d, on = tc === 4 || tc === 5; if (d.kind === 'air') return d.speed;
    if (u.ride) return on ? 16.7 * (dirt ? .78 : 1) : (u.type === 'inf' ? 8.2 : 6.2) * Math.min(1, G.speedMul('veh', tc));
    if (d.kind !== 'veh') return d.speed * G.speedMul(d.kind, tc);
    return on && d.road ? d.road * (dirt ? .78 : 1) : d.speed * (G.TRACKED[u.type] ? .8 : .6) * Math.min(1, G.speedMul(d.clr ? 'eng' : 'veh', tc));
  };
  // Quanto è riparata ogni cella per chi va a piedi: meno di 1 lungo siepi, case, margini di bosco e avvallamenti, di più in mezzo ai campi nudi.
  function coverField(M) {
    if (M.icov) return M.icov; const n = M.gw * M.gh, gw = M.gw, gh = M.gh, t = M.terr, vd = M.vd, hc = M.hc, a = M.icov = new Float32Array(n);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const k = y * gw + x, v = vd ? vd[k] : 0; let c = 1.3;
      if (t[k] === 1 || t[k] === 2) c = .85; else if (v > 100) c = .8; else if (v > 35) c = .95;
      if (c > .9 && x > 0 && y > 0 && x < gw - 1 && y < gh - 1) for (const j of [k - 1, k + 1, k - gw, k + gw]) if (t[j] === 6 || t[j] === 1 || t[j] === 7 || (vd && vd[j] > 80)) { c = .88; break; }
      if (x > 5 && y > 5 && x < gw - 6 && y < gh - 6) { const m = (hc[k - 6] + hc[k + 6] + hc[k - 6 * gw] + hc[k + 6 * gw]) / 4 - hc[k]; if (m > 1) c *= .87; else if (m < -1) c *= 1.12; }   // un fosso ripara, un crinale espone
      a[k] = c; }
    return a;
  }
  G.coverField = coverField;
  G.pk = u => u.d.clr ? 'eng' : u.ride ? 'veh' : u.d.kind;   // come cerca la strada: a piedi, sul mezzo, col genio
  G.inRear = (side, x) => side ? x > W * .75 : x < W * .25;
  G.speedMul = function (kind, c) { const p = G.PCOST[kind]; return p && p[c] ? 1 / p[c] : .35; };

  // Si è sulla strada se si hanno le ruote sull'asfalto, non se il quadretto di dieci metri ha il centro sulla via: chi tiene la destra
  // sta spesso in un quadretto «di campo». Ritorna la via (o null).
  G.roadUnder = function (M, x, y) {
    const rd = M.rd; if (!rd) return null; const gw = M.gw, gh = M.gh, cx = (x / C) | 0, cy = (y / C) | 0; let best = null;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const X = cx + a, Y = cy + b; if (X < 0 || Y < 0 || X >= gw || Y >= gh) continue; const r = rd[Y * gw + X]; if (r < 0) continue; const road = M.roads[r >> 13]; if (road === best) continue; const P = road.P, seg = r & 8191;
      for (let j = Math.max(0, seg - 1); j <= Math.min(P.length - 2, seg + 1); j++) { const A = P[j], B = P[j + 1], sx = B.x - A.x, sy = B.y - A.y, sl = sx * sx + sy * sy || 1, u = clamp(((x - A.x) * sx + (y - A.y) * sy) / sl, 0, 1), dx = A.x + sx * u - x, dy = A.y + sy * u - y, lim = road.w / 2 + .8; if (dx * dx + dy * dy <= lim * lim) { if (!best || (best.dirt && !road.dirt)) best = road; break; } } }
    return best;
  };
  let PF = null;
  G.findPath = function (M, x0, y0, x1, y1, kind, road) {
    if (kind === 'air') return [{ x: x1, y: y1 }];
    const gw = M.gw, gh = M.gh, terr = M.terr, n = gw * gh, pc = G.WCOST[kind] || G.WCOST.veh, long = Math.hypot(x1 - x0, y1 - y0) > 700, foot = kind === 'inf' && !road;
    // «Strada»: quasi solo strade. A piedi: la via più corta tra quelle riparate, lontano dagli occhi dei nemici che si conoscono.
    const cost = road ? [pc[0], pc[1], pc[2], 0, kind === 'inf' ? .45 : .17, kind === 'inf' ? .45 : .17, 0, pc[7], pc[8], pc[9]] : pc, av = M.av || null;
    const mul = foot ? coverField(M) : null, ex = foot && M.ex ? M.ex : null;
    const minc = Math.min(cost[4], cost[0]), hc = foot ? (long ? 1 : .72) : long ? minc * 1.5 + .12 : minc;
    const s = M.near(x0, y0, kind); let t = M.near(x1, y1, kind);
    let end = M.idx(x1, y1) === t ? { x: x1, y: y1 } : M.center(t);
    if (s === t) return [end];
    const cp = M.comp && M.comp[kind];
    if (cp && cp[s] && cp[t] && cp[s] !== cp[t]) {
      // Meta su un'altra isola (una corte chiusa, l'altra riva senza ponte): si ripiega sulla cella più vicina dell'isola di partenza.
      const tx0 = t % gw, ty0 = t / gw | 0, want = cp[s]; let best = -1;
      for (let r = 1; r < 150 && best < 0; r++) {
        let bd = 1e9;
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx += (dy === -r || dy === r) ? 1 : 2 * r) {
          const X = tx0 + dx, Y = ty0 + dy; if (X < 0 || Y < 0 || X >= gw || Y >= gh) continue;
          const j = Y * gw + X; if (cp[j] !== want || !cost[terr[j]]) continue;
          const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = j; }
        }
      }
      if (best < 0) return [M.center(s)];
      t = best; end = M.center(t); if (s === t) return [end];
    }
    if (!PF || PF.n !== n) PF = { n, g: new Float32Array(n), from: new Int32Array(n), seen: new Uint32Array(n), closed: new Uint32Array(n), stamp: 0, hf: [], hi: [] };
    const g = PF.g, from = PF.from, seen = PF.seen, closed = PF.closed, st = ++PF.stamp, hf = PF.hf, hi = PF.hi; hf.length = hi.length = 0;
    const tx = t % gw, ty = t / gw | 0;
    const push = (f, i) => {
      let k = hf.length; hf.push(f); hi.push(i);
      while (k > 0) { const p = (k - 1) >> 1; if (hf[p] <= f) break; hf[k] = hf[p]; hi[k] = hi[p]; k = p; }
      hf[k] = f; hi[k] = i;
    };
    const pop = () => {
      const top = hi[0], lf = hf.pop(), li = hi.pop(), m = hf.length;
      if (m) {
        let k = 0;
        for (;;) { let c = 2 * k + 1; if (c >= m) break; if (c + 1 < m && hf[c + 1] < hf[c]) c++; if (hf[c] >= lf) break; hf[k] = hf[c]; hi[k] = hi[c]; k = c; }
        hf[k] = lf; hi[k] = li;
      }
      return top;
    };
    g[s] = 0; seen[s] = st; from[s] = -1; push(0, s); let near = s, nd = 1e9, found = false;
    while (hf.length) {
      const c = pop(); if (c === t) { found = true; break; } if (closed[c] === st) continue; closed[c] = st;
      const cx = c % gw, cy = c / gw | 0, cc = (cost[terr[c]] || 1) * (mul ? mul[c] * (ex ? ex[(cy >> 3) * M.exw + (cx >> 3)] : 1) : 1);
      { const ax = Math.abs(cx - tx), ay = Math.abs(cy - ty), h = ax + ay; if (h < nd) { nd = h; near = c; } }
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= gw || Y >= gh) continue;
        const j = Y * gw + X; if (closed[j] === st) continue;
        let cj = cost[terr[j]]; if (!cj) continue; if (mul) cj *= mul[j] * (ex ? ex[(Y >> 3) * M.exw + (X >> 3)] : 1);
        if (dx && dy && (!cost[terr[cy * gw + X]] || !cost[terr[Y * gw + cx]])) continue;
        const ng = g[c] + (cj + cc) * (dx && dy ? .7071 : .5) + (av && av[j] ? 12 : 0);   // i campi minati noti si aggirano
        if (seen[j] !== st || ng < g[j]) {
          g[j] = ng; from[j] = c; seen[j] = st;
          const ax = Math.abs(X - tx), ay = Math.abs(Y - ty);
          push(ng + hc * (Math.max(ax, ay) + .4142 * Math.min(ax, ay)), j);
        }
      }
    }
    // Meta irraggiungibile (per esempio una corte chiusa): si va al punto raggiungibile più vicino.
    if (!found) { if (near === s) return [M.center(s)]; t = near; end = M.center(t); }
    const cells = []; for (let c = t; c !== s && c >= 0; c = from[c]) cells.push(c);
    cells.reverse();
    const out = []; let pdx = 9, pdy = 9, prev = s;
    for (const c of cells) {
      const dx = c % gw - prev % gw, dy = (c / gw | 0) - (prev / gw | 0);
      if (dx !== pdx || dy !== pdy) { if (prev !== s) out.push(M.center(prev)); pdx = dx; pdy = dy; }
      prev = c;
    }
    out.push(end);
    if ((kind === 'veh' || kind === 'eng') && cells.length) { try { return refine(M, x0, y0, cells, end, kind); } catch (e) { return out; } }
    return out;
  };
  // ---- I percorsi dei mezzi non vanno più da quadretto a quadretto. Sulla strada si segue la mezzeria vera, tenendo la destra dove
  // c'è posto; nei campi si tira dritto finché il terreno lo permette; ogni spigolo diventa una curva. ----
  function lineOk(M, ax, ay, bx, by, pc, wc, maxC, av) {
    const L = Math.hypot(bx - ax, by - ay); if (L < 1) return true; const n = Math.max(1, Math.ceil(L / 5)), terr = M.terr, ox = -(by - ay) / L * 2.5, oy = (bx - ax) / L * 2.5;
    for (let i = 1; i < n; i++) { const x = ax + (bx - ax) * i / n, y = ay + (by - ay) * i / n; for (let s = -1; s <= 1; s++) { const k = M.idx(x + ox * s, y + oy * s), t = terr[k]; if (!pc[t] || wc[t] > maxC || (av && av[k])) return false; } }
    return true;
  }
  function refine(M, x0, y0, cells, end, kind) {
    const gw = M.gw, terr = M.terr, rd = M.rd, RD = M.roads, pc = G.PCOST[kind] || G.PCOST.veh, wc = G.WCOST[kind] || G.WCOST.veh, av = M.av || null, n = cells.length;
    const X = c => (c % gw + .5) * C, Y = c => ((c / gw | 0) + .5) * C, raw = [];   // x, y, sulla strada, costo
    // il punto della mezzeria di una via più vicino a (x, y), cercato attorno a un suo tratto
    const PR = { d: 0, x: 0, y: 0, ex: 1, ey: 0, seg: 0 }, proj = (road, seg, span, x, y) => { const P = road.P; PR.d = 1e18;
      for (let j = Math.max(0, seg - span); j <= Math.min(P.length - 2, seg + span); j++) { const A = P[j], B = P[j + 1], sx = B.x - A.x, sy = B.y - A.y, sl = sx * sx + sy * sy || 1, u = clamp(((x - A.x) * sx + (y - A.y) * sy) / sl, 0, 1), qx = A.x + sx * u, qy = A.y + sy * u, d = (qx - x) * (qx - x) + (qy - y) * (qy - y); if (d < PR.d) { PR.d = d; PR.x = qx; PR.y = qy; const il = 1 / Math.sqrt(sl); PR.ex = sx * il; PR.ey = sy * il; PR.seg = j; } } return PR; };
    let cur = null, cseg = 0;   // la via che si sta percorrendo: agli incroci si resta su quella finché ci passa sotto le ruote
    for (let i = 0; i < n; i++) {
      const c = cells[i], t = terr[c]; let x = X(c), y = Y(c), on = 0;
      if ((t === 4 || t === 5) && rd && rd[c] >= 0) {
        const ia = i - 2, ib = Math.min(n - 1, i + 2), ax = ia < 0 ? x0 : X(cells[ia]), ay = ia < 0 ? y0 : Y(cells[ia]);
        let tx = X(cells[ib]) - ax, ty = Y(cells[ib]) - ay; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
        let road = RD[rd[c] >> 13], q = null;
        if (cur && cur !== road) { q = proj(cur, cseg, 8, x, y); const lim = Math.max(5.2, cur.w / 2) + 6; if (q.d > lim * lim || Math.abs(q.ex * tx + q.ey * ty) < .5) q = null; else road = cur; }
        if (!q) q = proj(road, rd[c] & 8191, 1, x, y);
        const dot = q.ex * tx + q.ey * ty; if (Math.abs(dot) < (road === cur ? .5 : .62)) continue;   // si sta attraversando un'altra via: non è un punto della nostra
        cur = road; cseg = q.seg;
        const sg = dot > 0 ? 1 : -1, lane = road.dirt || road.w < 6.5 || t === 5 ? 0 : Math.min(2.1, road.w * .24);
        x = q.x - q.ey * sg * lane; y = q.y + q.ex * sg * lane; on = 1;
      } else if (t !== 4 && t !== 5) cur = null;
      raw.push(x, y, on, wc[t] || 1);
    }
    const m = raw.length / 4, out = [[x0, y0]]; let i = 0;
    while (i < m) {
      if (raw[i * 4 + 2]) { out.push([raw[i * 4], raw[i * 4 + 1]]); i++; continue; }   // sulla strada ogni punto conta
      const a = out[out.length - 1]; let e = i; while (e + 1 < m && !raw[(e + 1) * 4 + 2] && e - i < 60) e++;
      let j = e; while (j > i) { let mc = 0; for (let k = i; k <= j; k++) if (raw[k * 4 + 3] > mc) mc = raw[k * 4 + 3]; if (lineOk(M, a[0], a[1], raw[j * 4], raw[j * 4 + 1], pc, wc, mc + .01, av)) break; j = i + ((j - i) >> 1); }
      out.push([raw[j * 4], raw[j * 4 + 1]]); i = j + 1;
    }
    while (out.length > 1 && Math.hypot(out[out.length - 1][0] - end.x, out[out.length - 1][1] - end.y) < 15) out.pop();   // gli ultimi metri si fanno dritti verso la meta, senza lo scarto dalla corsia
    out.push([end.x, end.y]);
    const cl = [out[0]];
    for (let k = 1; k < out.length; k++) { const p = out[k], q = cl[cl.length - 1], last = k === out.length - 1, d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (last) { if (d < 3 && cl.length > 1) cl[cl.length - 1] = p; else cl.push(p); continue; }
      if (d < 3) continue;
      if (cl.length > 1) { const r = cl[cl.length - 2]; if ((p[0] - q[0]) * (q[0] - r[0]) + (p[1] - q[1]) * (q[1] - r[1]) < 0 && d < 12) continue; }   // un passo indietro di pochi metri è lo zig-zag tra i quadretti, non una svolta
      cl.push(p); }
    return fluid(M, cl, kind);
  }
  // Gli spigoli diventano curve (se la curva non finisce dentro un muro o in acqua) e il percorso è ridato a passi di sette metri.
  function fluid(M, P0, kind) {
    // prima si tolgono i punti che stanno in fila (entro una spanna): un rettilineo torna un tratto solo e le svolte hanno spazio per diventare curve larghe
    const P = [P0[0]]; { let a = 0; for (let i = 2; i < P0.length; i++) { const A = P0[a], B = P0[i], ex = B[0] - A[0], ey = B[1] - A[1], el = Math.hypot(ex, ey) || 1; let ok = el < 60; if (ok) for (let k = a + 1; k < i; k++) if (Math.abs((P0[k][0] - A[0]) * ey - (P0[k][1] - A[1]) * ex) / el > .35) { ok = false; break; } if (!ok) { P.push(P0[i - 1]); a = i - 1; } } if (P0.length > 1) P.push(P0[P0.length - 1]); }
    const pc = G.PCOST[kind] || G.PCOST.veh, terr = M.terr, R = [P[0]];
    for (let i = 1; i < P.length - 1; i++) {
      const a = R[R.length - 1], b = P[i], c = P[i + 1], ux = a[0] - b[0], uy = a[1] - b[1], vx = c[0] - b[0], vy = c[1] - b[1], la = Math.hypot(ux, uy), lc = Math.hypot(vx, vy);
      if (la < .5 || lc < .5) { R.push(b); continue; }
      const cs = -(ux * vx + uy * vy) / (la * lc); if (cs > .992) { R.push(b); continue; }   // meno di sette gradi: resta com'è
      const cut = Math.min(la * .45, lc * .45, ux * vy - uy * vx > 0 ? 6 : 11), p1 = [b[0] + ux / la * cut, b[1] + uy / la * cut], p2 = [b[0] + vx / lc * cut, b[1] + vy / lc * cut];
      if (!pc[terr[M.idx((p1[0] + 2 * b[0] + p2[0]) / 4, (p1[1] + 2 * b[1] + p2[1]) / 4)]] || !pc[terr[M.idx((p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2)]]) { R.push(b); continue; }
      R.push(p1); for (const t of [.25, .5, .75]) { const s = 1 - t; R.push([s * s * p1[0] + 2 * s * t * b[0] + t * t * p2[0], s * s * p1[1] + 2 * s * t * b[1] + t * t * p2[1]]); } R.push(p2);
    }
    if (P.length > 1) R.push(P[P.length - 1]);
    const out = []; let acc = 0, nx = 7;
    for (let i = 1; i < R.length; i++) { const a = R[i - 1], b = R[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-6) continue; while (acc + L >= nx) { const t = (nx - acc) / L; out.push({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t }); nx += 7; } acc += L; }
    const e = R[R.length - 1], l = out[out.length - 1]; if (l && Math.hypot(l.x - e[0], l.y - e[1]) < 3) out.pop(); out.push({ x: e[0], y: e[1] });
    return out;
  }
  G.fluidPath = (M, pts, kind) => fluid(M, pts.map(p => [p.x, p.y]), kind);
  // Linea di vista: il raggio parte dagli occhi di chi guarda (ha metri sopra il terreno) e arriva alla sagoma del bersaglio
  // (hb). Lo fermano i dossi (più di due metri sopra il raggio), gli edifici più alti del raggio e più di 35 m di bosco; il fumo ferma sempre.
  // Chi sta sul margine di un bosco o dentro un edificio vede fuori: i primi metri attorno ai due capi non contano.
  // Il terreno cambia di rado, quindi il risultato tra due punti si ricorda finché non crolla o brucia qualcosa.
  G.los = function (S, ax, ay, bx, by, ha, hb) {
    const M = S.map, dx = bx - ax, dy = by - ay, d2 = dx * dx + dy * dy;
    for (const k of S.smokes) {
      const t = Math.max(0, Math.min(1, ((k.x - ax) * dx + (k.y - ay) * dy) / (d2 || 1)));
      const px = ax + dx * t - k.x, py = ay + dy * t - k.y;
      if (px * px + py * py < k.r * k.r * .7) return false;
    }
    if (d2 < 3600) return true;
    ha = ha || 2; hb = hb || 2;
    let lc = S.lc; if (!lc || S.lcV !== (S.lv || 0) || lc.size > 250000) { lc = S.lc = new Map(); S.lcV = S.lv || 0; }
    const key = ((((ay / 20) | 0) * 480 + ((ax / 20) | 0)) * 153600 + ((by / 20) | 0) * 480 + ((bx / 20) | 0)) * 64 + Math.min(7, (ha / 3) | 0) * 8 + Math.min(7, (hb / 3) | 0);
    const got = lc.get(key); if (got !== undefined) return got;
    const terr = M.terr, hc = M.hc, oh = M.oh, vdn = M.vd, vhh = M.vh, gw = M.gw, gh = M.gh, d = Math.sqrt(d2);
    const ia = Math.min(gh - 1, Math.max(0, (ay / C) | 0)) * gw + Math.min(gw - 1, Math.max(0, (ax / C) | 0)), ib = Math.min(gh - 1, Math.max(0, (by / C) | 0)) * gw + Math.min(gw - 1, Math.max(0, (bx / C) | 0));
    const za = hc[ia] + ha, zb = hc[ib] + hb, st0 = d > 2400 ? 20 : d > 800 ? 14 : 10, n = Math.ceil(d / st0), st = d / n, sx = dx / n, sy = dy / n, sz = (zb - za) / n;
    let x = ax, y = ay, z = za, veg = 0, ok = true;
    for (let i = 1; i < n; i++) {
      x += sx; y += sy; z += sz;
      const k = ((y / C) | 0) * gw + ((x / C) | 0), g = hc[k];
      if (z < g - 1.2) { ok = false; break; }      // un'onda del terreno di un paio di metri lascia ancora scorgere la sagoma; un dosso vero no
      const de = Math.min(i, n - i) * st;
      if (terr[k] === 6) { if (z < g + oh[k] && de > 8) { ok = false; break; } continue; }   // dietro un edificio non si vede
      const vd = vdn ? vdn[k] : (oh[k] ? 200 : 0);
      if (vd && z < g + (vhh ? vhh[k] : oh[k]) && de > 15 && (veg += st * vd / 255) > 18) { ok = false; break; }   // ~18 m di bosco fitto, 35 di rado, tre siepi

    }
    lc.set(key, ok);
    return ok;
  };

  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const ST_ACC = [1, .8, .5, .25], ST_SPD = [1, .9, .5, 1];
  G.clamp = clamp;
  G.terrAt = (M, x, y) => M.terr[clamp((y / C) | 0, 0, M.gh - 1) * M.gw + clamp((x / C) | 0, 0, M.gw - 1)];
  // Al coperto: nel bosco, tra le case, dentro un edificio; oppure dietro un'auto o una carcassa (M.cov, riempita dalla vista 3D quando posa i mezzi in sosta).
  G.inCover = (M, u) => { const c = G.terrAt(M, u.x, u.y); return c === 1 || c === 2 || c === 6 || c === 7 || !!(M.cov && M.cov.has(((u.x / 4) | 0) * 8192 + ((u.y / 4) | 0))); };
  const pass = (M, u, x, y) => { const c = G.terrAt(M, x, y); return c !== 3 && c !== 6; };
  // Quota dell'aereo d'attacco: scende in picchiata verso il bersaglio, poi riprende quota.
  G.jetAlt = u => { const j = u.jet, k = (j.tx - u.x) * j.dir; return k > 1500 ? 300 : k > 0 ? 120 + 180 * k / 1500 : Math.min(420, 120 + -k * .3); };
  // Altezza da cui una pedina guarda (e a cui la si vede): chi sta in un edificio conta dal piano più alto.
  G.eyeH = u => u.inb ? 1.7 + (u.inb.fl - 1) * 3.1 : u.d.kind === 'air' ? (u.d.ht || 40) : u.tr ? .7 : (u.d.ht || 2);
  const eyeH = G.eyeH;
  G.inDeploy = (side, x) => side ? x > W * .8 : x < W * .2;
  // Bonus di chi sta in un edificio: più piani, più vista, più gittata, più ostacoli scavalcati.
  G.floorVis = u => u.inb ? 1 + .08 * (u.inb.fl - 1) : 1;
  G.floorRange = u => u.inb ? 1 + .04 * (u.inb.fl - 1) : 1;

  G.newGame = function (o) {
    const M = o.M, fac = o.fac || [0, 1];
    const dk = [0, 1].map(i => (o.deck && o.deck[i]) || G.DECKS[fac[i]][Math.min(o.group ? [0, 1, 3][o.group[i]] ?? 1 : 1, G.DECKS[fac[i]].length - 1)]);
    return {
      map: M, opts: o, fac, defs: [G.facDefs(fac[0]), G.facDefs(fac[1])], t: 0, phase: 'deploy',
      units: [], shots: [], fx: [], decals: [], smokes: [], fires: [], cleared: [], ev: [], wnd: [], trenches: [], cqs: [],
      blds: M.buildings.map(b => { const hp = b.tw ? 22 : 7 + b.fl * 8; return Object.assign({ hp, max: hp, occ: null, dead: false, st: 0, fl0: b.fl }, b); }),
      // Difficoltà: l'avversario parte con meno punti e ne guadagna meno, tira peggio, scorge più lentamente e reagisce più tardi.
      pts: [Math.round(G.START_PTS * [1.1, 1, 1][o.diff]), Math.round(G.START_PTS * [.6, .9, 1.15][o.diff])], score: [0, 0], aiMul: [.5, .85, 1.25][o.diff],
      accMul: [[1.08, 1, 1][o.diff], [.72, .9, 1.04][o.diff]], detMul: [1, [.6, .85, 1][o.diff]], supMul: [[.8, 1, 1][o.diff], 1],
      autoSup: [true, true], locs: [[], []], warn: [],
      goal: o.mode === 'kill' ? [2500, 4500, 7000][o.len] : [1500, 2500, 4000][o.len], limit: [1500, 2400, 3600, Infinity][o.time ?? o.len], conqT: [0, 0], works: [], deb: new Map(),
      avail: [Object.assign({}, dk[0].a), Object.assign({}, dk[1].a, o.diff ? {} : { irbm: 0, tbm: Math.min(1, dk[1].a.tbm || 0), cru: Math.min(1, dk[1].a.cru || 0), tos: Math.min(1, dk[1].a.tos || 0) })],
      strikes: [dk[0].strikes, Math.round(dk[1].strikes * [.5, .8, 1][o.diff])], strikeCd: [0, o.diff ? 0 : 240], nextId: 1, deck: dk,
      obs: new Map(), mines: new Map(), mk: [new Uint8Array(M.gw * M.gh), new Uint8Array(M.gw * M.gh)], burns: [], secs: [],
      stats: [{ lost: 0, kills: 0, lostVal: 0, wn: 0, wsaved: 0, wdead: 0 }, { lost: 0, kills: 0, lostVal: 0, wn: 0, wsaved: 0, wdead: 0 }],
      acc: { vis: 0, tg: 0, sec: 0, inc: 0 }, winner: -1,
      zones: M.zones.map(z => Object.assign({ own: -1, prog: 0, cs: -1, cont: false }, z))
    };
  };

  G.spawn = function (S, side, type, x, y) {
    const d = S.defs[side][type], f = side ? Math.PI : 0;
    const u = {
      id: S.nextId++, side, type, d, x, y, face: f, aim: f, hp: d.hp, sup: 0, st: 0, rout: 0, path: null, pi: 0, ord: null,
      wcd: d.w.map(() => Math.random()), ammo: d.w.map(w => w.ammo), wt: d.w.map(() => null), hold: false,
      lastHit: -99, lastFire: -99, still: 9, spotted: false, ghost: null, stock: d.stock || 0, alive: true, mv: false,
      kills: 0, fire: null, engaged: false, led: false, ai: null, inb: null, tr: null, dig: null, cq: null, busy: 0, smk: -99,
      iam: d.icpt ? d.icpt.iam || 0 : 0, icd: 0, cb: false, manT: -99,
      fuel: d.fuel || 0, dry: false, imm: false, optk: false, gunk: false, ret: null, mst: d.miner || 0, lay: d.layer || 0, pont: d.pont || 0, ck: -1
    };
    S.units.push(u);
    return u;
  };

  G.buyCheck = function (S, side, type) {
    if (!(S.avail[side][type] > 0)) return 'Pedine esaurite';
    if (S.pts[side] < S.defs[side][type].cost) return 'Punti insufficienti';
    return '';
  };

  // Compra una pedina: nello schieramento compare dove tocchi, in battaglia entra dal bordo e marcia fin lì.
  G.buy = function (S, side, type, x, y) {
    const err = G.buyCheck(S, side, type); if (err) return err;
    const d = S.defs[side][type], M = S.map; let u;
    x = clamp(x, 20, W - 20); y = clamp(y, 20, H - 20);
    const pkd = d.kind === 'inf' ? 'veh' : d.clr ? 'eng' : d.kind;
    const ground = (px, py) => { if (d.kind === 'air') return { x: px, y: py }; const i = M.near(px, py, pkd); return M.idx(px, py) === i ? { x: px, y: py } : M.center(i); };
    if (d.depot) {
      if (!G.inRear(side, x)) return 'Il deposito va nelle tue retrovie: il quarto di mappa dal tuo lato';
      const p = ground(x, y); u = G.spawn(S, side, type, p.x, p.y);
    } else if (S.phase === 'deploy') {
      if (!G.inDeploy(side, x)) return 'Fuori dalla zona di schieramento';
      const p = ground(x, y); u = G.spawn(S, side, type, p.x, p.y);
    } else {
      // Si entra dal punto d'ingresso più vicino alla meta.
      let e = M.entries[side][0], bd = 1e9; for (const q of M.entries[side]) { const dd = Math.hypot(q.x - x, q.y - y); if (dd < bd) { bd = dd; e = q; } }
      const p = ground(e.x, clamp(e.y + (Math.random() - .5) * 160, 20, H - 20));
      u = G.spawn(S, side, type, p.x, p.y);
      G.order(S, [u], d.kind === 'veh' ? 'fast' : 'move', x, y);
    }
    if (d.kind === 'inf') { u.mnt = u.ride = true; if (u.path) u.path = G.findPath(M, u.x, u.y, x, y, 'veh', u.ord && u.ord.k === 'fast'); }   // la fanteria arriva sui suoi mezzi
    S.pts[side] -= d.cost; S.avail[side][type]--;
    return u;
  };

  // Lasciare il posto: l'edificio, la trincea (che resta scavata per chi verrà), lo scavo in corso, lo scontro in una casa.
  function leave(u) { if (u.inb) { u.inb.occ = null; u.inb = null; } if (u.tr) { u.tr.occ = null; u.tr = null; } u.dig = null; u.cq = null; }
  G.leave = leave;

  // Ordine di movimento a un gruppo: k = 'move' | 'attack' | 'fast'. Con tgt: attacca quella pedina.
  G.order = function (S, units, k, x, y, tgt) {
    units = units.filter(u => u.alive && !u.d.jet && u.rout <= 0 && u.d.speed > 0 && !u.imm && !u.dry);
    const n = units.length; if (!n) return;
    for (const u of units) { leave(u); u.job = null; u.clr = null; }
    if (tgt) {
      for (const u of units) { u.ord = { k: 'attack', tgt, x: tgt.x, y: tgt.y, rp: 2.5 }; u.fire = null; u.pi = 0; }
      groupPaths(S, units, () => tgt, false);
      return;
    }
    let cx = 0, cy = 0; for (const u of units) { cx += u.x; cy += u.y; } cx /= n; cy /= n;
    const a = Math.atan2(y - cy, x - cx), px = -Math.sin(a), py = Math.cos(a), cols = Math.ceil(Math.sqrt(n * 1.8)), sp = 30;
    const sorted = units.slice().sort((p, q) => (p.x * px + p.y * py) - (q.x * px + q.y * py));
    sorted.forEach((u, i) => {
      const r = (i / cols) | 0, c = i % cols, rowN = Math.min(cols, n - r * cols), off = (c - (rowN - 1) / 2) * sp;
      const tx = clamp(x + px * off - Math.cos(a) * r * sp, 15, W - 15), ty = clamp(y + py * off - Math.sin(a) * r * sp, 15, H - 15);
      u.ord = { k, x: tx, y: ty, tgt: null }; u.fire = null; u.pi = 0;
    });
    groupPaths(S, sorted, u => u.ord, k === 'fast');
  };

  // Percorsi di un gruppo. Le pedine vicine che vanno lontano condividono un tronco: lo raggiungono poco più
  // avanti e lo lasciano poco prima della meta. Così un ordine a cinquanta pedine costa pochi calcoli lunghi.
  function groupPaths(S, units, dest, road) { const M = S.map; M.av = units.length && !units[0].d.mcl ? S.mk[units[0].side] : null; M.ex = !road && units.some(u => u.d.kind === 'inf' && !u.ride) ? exposure(S, units[0].side) : null; try { groupPaths0(S, units, dest, road); } finally { M.av = null; M.ex = null; } }
  // Dove si è visti: per ogni quadretto di 80 metri, quanti nemici conosciuti lo tengono sotto gli occhi. Si rifà ogni otto secondi, solo se serve.
  function exposure(S, side) {
    const M = S.map, E = S.expo || (S.expo = [null, null]); if (E[side] && S.t - E[side].t < 8) return E[side].a;
    const w = M.exw = Math.ceil(M.gw / 8), h = Math.ceil(M.gh / 8), a = new Float32Array(w * h).fill(1); let any = 0;
    for (const e of S.units) { if (!e.alive || e.side === side || !e.spotted || !e.d.w.length || e.d.w[0].ind || e.d.jet) continue; if (++any > 10) break;
      const R = Math.min(900, Math.max(450, (e.d.opt || 900) * .5)), r = Math.ceil(R / 80), cx = (e.x / 80) | 0, cy = (e.y / 80) | 0;
      for (let y = Math.max(0, cy - r); y <= Math.min(h - 1, cy + r); y++) for (let x = Math.max(0, cx - r); x <= Math.min(w - 1, cx + r); x++) { const X = Math.min(W - 5, x * 80 + 40), Y = Math.min(H - 5, y * 80 + 40); if (Math.hypot(X - e.x, Y - e.y) > R || !G.los(S, e.x, e.y, X, Y, eyeH(e), 1.2)) continue; a[y * w + x] = Math.min(3, a[y * w + x] + .85); } }
    E[side] = { t: S.t, a }; return a;
  }
  function groupPaths0(S, units, dest, road) {
    const M = S.map, trunks = [];
    for (const u of units) {
      const d = dest(u), kind = G.pk(u);
      if (kind === 'air') { u.path = [{ x: d.x, y: d.y }]; continue; }
      const far = Math.hypot(d.x - u.x, d.y - u.y) > 700; let tk = null;
      if (far) for (const t of trunks) if (t.kind === kind && Math.hypot(t.x - u.x, t.y - u.y) < 340 && Math.hypot(t.dx - d.x, t.dy - d.y) < 340) { tk = t; break; }
      if (!tk) {
        u.path = G.findPath(M, u.x, u.y, d.x, d.y, kind, road);
        if (far && u.path.length) {
          const pts = [{ x: u.x, y: u.y }].concat(u.path), seg = []; let L = 0;
          for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); seg.push(l); L += l; }
          if (L > 640) trunks.push({ kind, x: u.x, y: u.y, dx: d.x, dy: d.y, pts, seg, L });
        }
        continue;
      }
      const at = s => {
        let a = 0;
        for (let i = 0; i < tk.seg.length; i++) { if (a + tk.seg[i] >= s) { const f = (s - a) / (tk.seg[i] || 1); return { i, x: tk.pts[i].x + (tk.pts[i + 1].x - tk.pts[i].x) * f, y: tk.pts[i].y + (tk.pts[i + 1].y - tk.pts[i].y) * f }; } a += tk.seg[i]; }
        const q = tk.pts[tk.pts.length - 1]; return { i: tk.seg.length - 1, x: q.x, y: q.y };
      };
      const J = at(250), K = at(tk.L - 250);
      const head = G.findPath(M, u.x, u.y, J.x, J.y, kind, false), tail = G.findPath(M, K.x, K.y, d.x, d.y, kind, false);
      u.path = head.concat(tk.pts.slice(J.i + 1, K.i + 1), [{ x: K.x, y: K.y }], tail);
      if (kind === 'veh' || kind === 'eng') { try { u.path = fluid(M, [[u.x, u.y]].concat(u.path.map(q => [q.x, q.y])), kind); } catch (e) { /* resta com'è */ } }
    }
  }

  // La fanteria entra nell'edificio indicato; le altre squadre scelgono gli edifici liberi lì vicino.
  G.orderEnter = function (S, units, bi, force) {
    units = units.filter(u => u.alive && u.d.kind === 'inf' && u.rout <= 0);
    const b0 = S.blds[bi]; if (!units.length || !b0) return 0;
    // Edificio tenuto dal nemico (e lo si sa): non si entra, si assalta. Fino a tre squadre, le più vicine.
    if (!b0.dead && b0.occ && b0.occ.alive && b0.occ.side !== units[0].side && (b0.occ.spotted || force)) {
      units.sort((p, q) => Math.hypot(p.x - b0.x, p.y - b0.y) - Math.hypot(q.x - b0.x, q.y - b0.y)); let k = 0;
      for (const u of units.slice(0, 3)) { leave(u); u.ord = { k: 'assault', b: b0, x: b0.x, y: b0.y, tgt: null }; u.fire = null; u.pi = 0; u.path = G.findPath(S.map, u.x, u.y, b0.x, b0.y, 'inf', false); k++; }
      return k;
    }
    const taken = new Set(), free = b => !b.dead && (!b.occ || units.indexOf(b.occ) >= 0) && !taken.has(b); let n = 0;
    units.sort((p, q) => Math.hypot(p.x - b0.x, p.y - b0.y) - Math.hypot(q.x - b0.x, q.y - b0.y));
    for (const u of units) {
      let b = free(b0) ? b0 : null;
      if (!b) { let bd = 170; for (const c of S.blds) { if (!free(c)) continue; const d = Math.hypot(c.x - b0.x, c.y - b0.y); if (d < bd) { bd = d; b = c; } } }
      if (!b) continue;
      taken.add(b); n++;
      if (u.inb === b) continue;
      leave(u);
      u.mnt = u.ride = false; u.ord = { k: 'enter', b, x: b.x, y: b.y, tgt: null }; u.fire = null; u.pi = 0; u.path = G.findPath(S.map, u.x, u.y, b.x, b.y, 'inf', false);
    }
    return n;
  };

  // ---------- trasporti, edifici, trincee, genio ----------
  // La fanteria viaggia sui suoi mezzi (camion, blindati da trasporto, fuoristrada): veloce, ma non spara e si fa vedere da lontano.
  // «Scendi» la mette a piedi (il mezzo torna nelle retrovie); «Sali» richiama il mezzo, che arriva in 10-18 secondi se non si è sotto il fuoco.
  // Sotto il fuoco gli uomini scendono da soli.
  G.orderDismount = function (S, units) {
    let n = 0;
    for (const u of units) if (u.alive && u.mnt) {
      u.mnt = u.ride = false; u.callT = 0; n++; S.ev.push({ k: 'dismount', u, x: u.x, y: u.y });
      if (u.path && u.path.length) { const e = u.path[u.path.length - 1]; u.path = G.findPath(S.map, u.x, u.y, e.x, e.y, 'inf', false); u.pi = 0; }
    }
    return n;
  };
  G.orderMount = function (S, units) {
    let n = 0;
    for (const u of units) if (u.alive && u.d.kind === 'inf' && !u.mnt && !u.cq && u.rout <= 0 && !u.callT) { leave(u); u.dig = null; u.callT = S.t + (S.t - u.lastHit < 8 ? 18 : 10); n++; }
    return n;
  };
  // Entrare negli edifici: ogni squadra va nel più vicino libero (o nel proprio bunker) entro 400 m.
  G.orderEnterNear = function (S, units) {
    const foot = units.filter(u => u.alive && u.d.kind === 'inf' && u.rout <= 0 && !u.inb && !u.cq), taken = new Set(); let n = 0;
    for (const u of foot) {
      let best = null, bd = 400;
      for (const b of S.blds) { if (b.dead || taken.has(b) || (b.occ && b.occ !== u) || (b.bunker && b.side !== u.side && b.occ)) continue; const dx = b.x - u.x, dy = b.y - u.y; if (dx > bd || dx < -bd || dy > bd || dy < -bd) continue; const d = Math.hypot(dx, dy) - (b.bunker && b.side === u.side ? 120 : 0); if (d < bd) { bd = d; best = b; } }
      if (!best) continue; taken.add(best); n++; leave(u); u.mnt = u.ride = false; u.callT = 0; u.dig = null;
      u.ord = { k: 'enter', b: best, x: best.x, y: best.y, tgt: null }; u.fire = null; u.pi = 0; u.path = G.findPath(S.map, u.x, u.y, best.x, best.y, 'inf', false);
    }
    return n;
  };
  // Entrare in trincea: ogni squadra va al tratto libero più vicino entro 450 m.
  G.orderTrenchIn = function (S, units, fix) {
    const foot = units.filter(u => u.alive && u.d.kind === 'inf' && u.rout <= 0 && !u.cq), taken = new Set(); let n = 0;
    for (const u of foot) {
      if (u.tr && u.tr.lvl > 1) { n++; continue; }
      let best = null, bd = 450; for (const t of S.trenches) { if ((t.occ && t.occ !== u) || taken.has(t) || t.lvl < 2 || (t.blk && !fix)) continue; if (fix && !(t.col > 0)) continue; const d = Math.hypot(t.x - u.x, t.y - u.y); if (d < bd) { bd = d; best = t; } }
      if (!best) continue; taken.add(best); n++; leave(u); u.mnt = u.ride = false; u.callT = 0; u.dig = null;
      u.ord = { k: 'trench', t: best, x: best.x, y: best.y, tgt: null }; u.fire = null; u.pi = 0; u.path = G.findPath(S.map, u.x, u.y, best.x, best.y, 'inf', false);
    }
    return n;
  };
  // Escavatore: trincea lungo un tracciato (fino a 400 m). Va al primo punto, poi avanza scavando; ogni 20 m nasce un tratto che una squadra può occupare.
  G.DIG_SPD = 3.2;
  G.orderDigTrench = function (S, u, pts) {
    if (!u || !u.alive || !u.d.digger) return 'Serve un escavatore';
    pts = pts.map(p => ({ x: clamp(p.x, 10, W - 10), y: clamp(p.y, 10, H - 10) })); const P = [pts[0]]; let L = 0;
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i].x - P[P.length - 1].x, pts[i].y - P[P.length - 1].y); if (l < 4) continue; if (L + l > 400) { const k = (400 - L) / l; P.push({ x: P[P.length - 1].x + (pts[i].x - P[P.length - 1].x) * k, y: P[P.length - 1].y + (pts[i].y - P[P.length - 1].y) * k }); L = 400; break; } P.push(pts[i]); L += l; }
    if (L < 15) return 'Tracciato troppo corto';
    G.order(S, [u], 'move', P[0].x, P[0].y);
    const wk = { id: S.nextId++, k: 'tr', side: u.side, pts: P, L, dug: 0, ph: 'go', next: 20 }; S.works.push(wk); u.job = wk;
    S.ev.push({ k: 'work', wk }); return '';
  };
  // Bunker: l'escavatore va sul punto e lavora 50 secondi da fermo.
  G.orderBunker = function (S, u, x, y) {
    if (!u || !u.alive || !u.d.digger) return 'Serve un escavatore';
    const c = G.terrAt(S.map, x, y); if (c === 3 || c === 6 || c === 7) return 'Qui non si può costruire';
    for (const b of S.blds) if (b.bunker && !b.dead && Math.hypot(b.x - x, b.y - y) < 60) return 'C\'è già un bunker qui vicino';
    G.order(S, [u], 'move', x, y);
    const wk = { id: S.nextId++, k: 'bk', side: u.side, x, y, prog: 0, need: 50 }; S.works.push(wk); u.job = wk;
    S.ev.push({ k: 'work', wk }); return '';
  };
  // Ponte militare. Il punto toccato sta sull'acqua (o a pochi metri): si cerca la traversata più corta che passa di lì, da terra a terra.
  // Se cade nel vuoto lasciato dalla campata di un ponte, la scavalca alla quota dell'impalcato.
  G.bridgeSite = function (S, x, y, maxL = 230) {
    const M = S.map, wat = (px, py) => px < 6 || py < 6 || px > W - 6 || py > H - 6 ? 2 : M.terr[M.idx(px, py)] === 3 ? 1 : 0;
    let cx = x, cy = y; if (wat(x, y) !== 1) { let bd = 1e9; for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) { const px = x + dx * C, py = y + dy * C; if (wat(px, py) === 1) { const d = dx * dx + dy * dy; if (d < bd) { bd = d; const c = M.center(M.idx(px, py)); cx = c.x; cy = c.y; } } } if (bd > 1e8) return null; }
    const firm = (px, py) => { const t = M.terr[M.idx(px, py)]; return t !== 3 && t !== 6 && t !== 7; }; let best = null;
    for (let i = 0; i < 18; i++) { const a = i * Math.PI / 18, dx = Math.cos(a), dy = Math.sin(a); let t0 = 0, t1 = 0, w0, w1;
      while (t0 < maxL && (w0 = wat(cx - dx * (t0 + 2), cy - dy * (t0 + 2))) === 1) t0 += 2; while (t1 < maxL && (w1 = wat(cx + dx * (t1 + 2), cy + dy * (t1 + 2))) === 1) t1 += 2;
      const L = t0 + t1 + 4; if (w0 || w1 || L > maxL) continue; const ax = cx - dx * (t0 + 2), ay = cy - dy * (t0 + 2), bx = cx + dx * (t1 + 2), by = cy + dy * (t1 + 2);
      if (!firm(ax, ay) || !firm(bx, by) || !firm(ax - dx * 8, ay - dy * 8) || !firm(bx + dx * 8, by + dy * 8)) continue;
      // una traversata vera: l'acqua c'è anche una quindicina di metri più in qua e più in là. Una corda che taglia una rientranza della riva non è un ponte
      let okw = true; for (const o of [-15, 15]) { let w = 0, n = 0; for (let t = 4; t < L - 3; t += 4) { n++; if (wat(ax + dx * t - dy * o, ay + dy * t + dx * o) === 1) w++; } if (n && w < n * 0.6) okw = false; }
      if (!okw) continue;
      // tra i due tronconi di un ponte rotto si posa una passerella d'assalto, se il vuoto è di una campata (fino a 42 m); un ponte galleggiante non si appoggia a un troncone
      const ka = M.idx(ax - dx * 3, ay - dy * 3), kb = M.idx(bx + dx * 3, by + dy * 3), ta = M.terr[ka], tb = M.terr[kb]; let over = null;
      if (ta === 5 || tb === 5) { const ia = M.brAx ? M.brAx[ka] : 0, ib = M.brAx ? M.brAx[kb] : 0; if (!(ta === 5 && tb === 5 && ia && ia === ib && !M.brs[ia - 1].mil && L <= 42)) continue; over = M.brs[ia - 1]; }
      if (!best || L < best.L) best = { ax, ay, bx, by, L, dx, dy, over }; }
    return best; };
  G.orderBridge = function (S, u, x, y) {
    if (!u || !u.alive || !u.d.bridger) return 'Serve il mezzo dei pontieri';
    const M = S.map, s = G.bridgeSite(S, x, y); if (!s) return 'Qui non c\'è acqua da passare, oppure è troppo larga (massimo 220 m)';
    if (u.pont < s.L) return `Materiale da ponte insufficiente: servono ${Math.round(s.L)} m, ne restano ${Math.round(u.pont)} (camion e depositi lo ridanno)`;
    for (const w of S.works) if (w.k === 'br' && !w.done && Math.hypot((w.ax + w.bx) / 2 - (s.ax + s.bx) / 2, (w.ay + w.by) / 2 - (s.ay + s.by) / 2) < 40) return 'Qui si sta già gettando un ponte';
    // da quale riva: quella a cui il mezzo può arrivare
    const k = G.pk(u), cp = M.comp[k], cu = cp[M.near(u.x, u.y, k)], na = M.near(s.ax - s.dx * 14, s.ay - s.dy * 14, k), nb = M.near(s.bx + s.dx * 14, s.by + s.dy * 14, k), ra = cp[na] === cu, rb = cp[nb] === cu;
    if (!ra && !rb) return 'Il mezzo non può arrivare a nessuna delle due rive';
    const fromB = rb && (!ra || Math.hypot(u.x - s.bx, u.y - s.by) < Math.hypot(u.x - s.ax, u.y - s.ay));
    if (fromB) { [s.ax, s.bx] = [s.bx, s.ax]; [s.ay, s.by] = [s.by, s.ay]; s.dx = -s.dx; s.dy = -s.dy; }
    const c = M.center(fromB ? nb : na);
    G.order(S, [u], 'move', c.x, c.y);
    const wk = { id: S.nextId++, k: 'br', side: u.side, ax: s.ax, ay: s.ay, bx: s.bx, by: s.by, dx: s.dx, dy: s.dy, L: s.L, x: c.x, y: c.y, prog: 0, need: Math.max(35, s.L * 0.55), over: s.over, on: false, n: s.over ? 1 : Math.max(2, Math.round((s.L + 8) / 6.8)) };
    S.works.push(wk); u.job = wk; S.ev.push({ k: 'work', wk }); return '';
  };
  // Un ponte in più sulla carta: le celle d'acqua sotto diventano passaggio, le rive sono unite. Vale per i ponti militari.
  G.addBridge = function (S, ax, ay, bx, by, o = {}) {
    const M = S.map; if (!M.brs) { M.brs = []; M.brAx = new Uint8Array(M.terr.length); } if (M.brs.length >= 250) return null;
    const L = Math.hypot(bx - ax, by - ay) || 1, id = M.brs.length + 1, b = { x: (ax + bx) / 2, y: (ay + by) / 2, dx: (bx - ax) / L, dy: (by - ay) / L, L, n: o.n || 1, lv: o.lv ?? 1.1, li: o.li ?? 2.2, ref: o.ref || null, down: [], mil: true, side: o.side };
    M.brs.push(b); let nc = 0; const n = Math.max(2, Math.ceil(L / 4));
    for (let i = 0; i <= n; i++) { const px = ax + (bx - ax) * i / n, py = ay + (by - ay) * i / n; for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) { const qx = px + ox * C, qy = py + oy * C; if (qx < 1 || qy < 1 || qx > W - 1 || qy > H - 1) continue; const k = M.idx(qx, qy), c = M.center(k), t = (c.x - b.x) * b.dx + (c.y - b.y) * b.dy, sd = Math.abs((c.y - b.y) * b.dx - (c.x - b.x) * b.dy);
        if (Math.abs(t) > L / 2 + 1 || sd > 7.6 || M.terr[k] !== 3) continue; M.terr[k] = 5; M.oh[k] = 0; M.brAx[k] = id; nc++; } }
    S.lv = (S.lv || 0) + 1; if (M.recomp) M.recomp(); S.compDirty = false; S.compT = S.t; b.cells = nc; return b; };
  G.orderClear = function (S, u, x, y) {
    if (!u || !u.alive || !u.d.clr) return 'Serve il genio sgombero';
    G.order(S, [u], 'move', x, y); u.clr = { x, y, r: 60 }; return '';
  };
  const polyAt = (P, s) => { for (let i = 1; i < P.length; i++) { const l = Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y); if (s <= l || i === P.length - 1) { const k = Math.min(1, s / (l || 1)); return { x: P[i - 1].x + (P[i].x - P[i - 1].x) * k, y: P[i - 1].y + (P[i].y - P[i - 1].y) * k, a: Math.atan2(P[i].y - P[i - 1].y, P[i].x - P[i - 1].x) }; } s -= l; } return { x: P[0].x, y: P[0].y, a: 0 }; };
  G.polyAt = polyAt;
  function setDeb(S, k, orig) { const M = S.map; if (M.terr[k] === 7 || M.terr[k] === 3) return; S.deb.set(k, orig); M.terr[k] = 7; M.oh[k] = 2; }
  function clearDeb(S, k) { const M = S.map; if (M.terr[k] !== 7) return; const o = S.deb.get(k); M.terr[k] = o === undefined ? 2 : o; M.oh[k] = 0; S.deb.delete(k); S.lv = (S.lv || 0) + 1; S.compDirty = true; const c = M.center(k); S.ev.push({ k: 'clr', i: k, x: c.x, y: c.y }); }

  G.stop = function (units) { for (const u of units) { u.ord = null; u.path = null; u.fire = null; u.dig = null; u.cq = null; } };

  // Scavare: la fanteria ferma in campo aperto o nel bosco prepara prima le buche, poi una trincea vera.
  // I tempi sono accorciati per il gioco (dal vero servono ore): 40 secondi le buche, 140 la trincea.
  // A mano: 40 secondi le buche, 3 minuti la trincea, altri 3 per rivestirla di tavole come quelle dell'escavatore (che fa 20 metri in 6 secondi).
  const DIG1 = 40, DIG2 = 180, DIG3 = 360;
  G.DIG = [DIG1, DIG2, DIG3];
  G.canDig = (S, u) => u.alive && u.d.kind === 'inf' && u.rout <= 0 && !u.inb && !u.cq && !u.ride && !(u.tr && u.tr.lvl > 2) && (u.tr || G.terrAt(S.map, u.x, u.y) < 2);
  G.orderDig = function (S, units) {
    let n = 0;
    for (const u of units) { if (!G.canDig(S, u)) continue; u.ord = null; u.path = null; u.fire = null; const l = u.tr ? u.tr.lvl : 0; u.dig = { t: l >= 2 ? DIG2 : l ? DIG1 : 0, goal: Math.min(3, Math.max(2, l + 1)) }; n++; }
    return n;
  };
  // Riparare le trincee franate: l'escavatore ci va e riscava (8 secondi a tratto), le squadre le occupano e le rimettono a posto a mano (un minuto e più).
  G.orderFix = function (S, units) {
    let n = 0;
    for (const u of units) if (u.alive && u.d.digger && !u.job) { let best = null, bd = 1800; for (const t of S.trenches) { if (!(t.col > 0)) continue; const d = Math.hypot(t.x - u.x, t.y - u.y); if (d < bd) { bd = d; best = t; } }
      if (best) { const wk = { id: S.nextId++, k: 'fix', side: u.side, t: best }; S.works.push(wk); u.job = wk; n++; } }
    return n + G.orderTrenchIn(S, units.filter(u => u.d.kind === 'inf'), true);
  };
  // Ostacoli e mine lungo un tracciato (fino a 300 m): denti di drago, filo spinato, fascia minata.
  function lineJob(S, u, pts, k, kind) {
    pts = pts.map(p => ({ x: clamp(p.x, 10, W - 10), y: clamp(p.y, 10, H - 10) })); const P = [pts[0]]; let L = 0;
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i].x - P[P.length - 1].x, pts[i].y - P[P.length - 1].y); if (l < 4) continue; if (L + l > 300) { const q = (300 - L) / l; P.push({ x: P[P.length - 1].x + (pts[i].x - P[P.length - 1].x) * q, y: P[P.length - 1].y + (pts[i].y - P[P.length - 1].y) * q }); L = 300; break; } P.push(pts[i]); L += l; }
    if (L < 10) return 'Tracciato troppo corto';
    G.order(S, [u], 'move', P[0].x, P[0].y);
    const wk = { id: S.nextId++, k, kind, side: u.side, pts: P, L, dug: 0, ph: 'go', next: 0, n: 0 }; S.works.push(wk); u.job = wk; S.ev.push({ k: 'work', wk }); return '';
  }
  G.orderObstacle = function (S, u, pts, kind) { if (!u || !u.alive || !u.d.layer) return 'Serve il genio ostacoli'; if (u.lay <= 0) return 'Materiale finito: serve un camion dei rifornimenti'; return lineJob(S, u, pts, 'ob', kind === 'teeth' ? 'teeth' : 'wire'); };
  G.orderMines = function (S, u, pts) { if (!u || !u.alive || !u.d.miner) return 'Serve il posamine'; if (u.mst <= 0) return 'Mine finite: serve un camion dei rifornimenti'; return lineJob(S, u, pts, 'mn', 'at'); };
  G.orderSweep = function (S, u, x, y) { if (!u || !u.alive || !u.d.mcl) return 'Serve lo sminatore'; G.order(S, [u], 'move', x, y); u.swp = { x, y, r: 75 }; return ''; };
  // Filo spinato steso a mano dalla fanteria: 45 secondi per 40 metri, una ventina di passi davanti alla squadra.
  G.orderWire = function (S, units) { let n = 0; for (const u of units) if (u.alive && u.d.kind === 'inf' && !u.ride && !u.inb && !u.cq && u.rout <= 0 && !u.wire) { u.ord = null; u.path = null; u.wire = { t: 0 }; n++; } return n; };
  const freeTrench = (S, x, y, r) => { let best = null, bd = r; for (const t of S.trenches) { if (t.occ || t.blk) continue; const d = Math.hypot(t.x - x, t.y - y); if (d < bd) { bd = d; best = t; } } return best; };

  // Tiro indiretto. mode: niente = esplosivo, 'smoke' fumo (mortai), 'inc' incendiario (mortai e obici), 'mine' mine seminate
  // (lanciarazzi e missili balistici: dal vero AT2 sull'M270, ISDM Zemledeliye, razzi posamine).
  G.canMode = (u, mode) => { const w = u.d.w[0]; if (!w || !w.ind) return false; return mode === 'smoke' ? u.type === 'mort' : mode === 'inc' ? w.kind === 'shell' : mode === 'mine' ? u.type === 'mlrs' || u.type === 'tbm' : true; };
  G.orderFire = function (S, u, x, y, smoke) {
    const w = u.d.w[0]; if (!w || !w.ind) return 'Non ha tiro indiretto';
    const mode = smoke === true ? 'smoke' : smoke || '', d = Math.hypot(x - u.x, y - u.y);
    if (u.gunk) return 'Arma fuori uso: serve un camion dei rifornimenti';
    if (mode && !G.canMode(u, mode)) return 'Questo pezzo non ha quel tipo di colpo';
    if (d > w.r) return 'Fuori gittata'; if (d < w.min) return 'Troppo vicino'; if (u.ammo[0] <= 0) return 'Munizioni finite';
    u.ord = null; u.path = null;
    u.fire = { x, y, n: mode === 'smoke' ? 3 : w.salvo || (u.type === 'how' ? 4 : 6), smoke: mode === 'smoke', inc: mode === 'inc', mine: mode === 'mine', aim: w.aim, k: 0, obs: false };
    return '';
  };

  G.callStrike = function (S, side, x, y, mode) {
    if (S.phase !== 'battle') return 'Disponibile a battaglia iniziata';
    if (S.strikes[side] <= 0) return 'Attacchi aerei esauriti';
    if (S.strikeCd[side] > 0) return 'Aerei in riarmo';
    if (S.pts[side] < G.STRIKE_COST) return 'Punti insufficienti';
    S.pts[side] -= G.STRIKE_COST; S.strikes[side]--; S.strikeCd[side] = G.STRIKE_CD;
    const u = G.spawn(S, side, 'jet', side ? W + 300 : -300, clamp(y, 30, H - 30));
    u.jet = { tx: clamp(x, 0, W), ty: u.y, dir: side ? -1 : 1, drop: false, mode: mode === 'rocket' || mode === 'bb' || mode === 'nap' ? mode : 'bomb' };
    S.ev.push({ k: 'jet', side });
    return '';
  };

  function turn(a, b, max) {
    let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
    return a + clamp(d, -max, max);
  }

  // Danno di un colpo perforante: di spalle la corazza vale una classe in meno.
  function apDmg(w, e, sx, sy) {
    let arm = e.d.armor;
    let df = Math.abs(Math.atan2(sy - e.y, sx - e.x) - e.face) % (2 * Math.PI); if (df > Math.PI) df = 2 * Math.PI - df;
    if (df > 2) arm -= 1;
    if (arm <= 0) return Math.max(w.ap, w.dmg);
    if (w.pen >= arm) return w.ap * (1 + .2 * (w.pen - arm));
    if (w.pen === arm - 1) return w.ap * .2;
    return 0;
  }
  G.apDmg = apDmg;

  // Vista. Chi guarda: ottiche (opt), visore termico, altezza degli occhi, piani dell'edificio. Chi è guardato: sagoma (sig), riparo
  // (bosco, paese, edificio, buca, trincea), movimento, vampa dei colpi. L'ambiente: notte e maltempo accorciano tutto, meno a chi ha la termica.
  // La linea di vista passa sul rilievo vero, tra gli edifici e attraverso alberi e siepi (vedi G.los). Scorgere non è istantaneo:
  // vicino basta un attimo, al limite della vista servono alcuni secondi di osservazione; chi sparisce resta segnato per poco.
  G.envMul = (S, f) => { const E = S.env || {}; let k = E.fog || 1; if (E.night) k *= f.d.th ? .85 : .4; else if (E.dusk) k *= f.d.th ? .95 : .7; if (f.d.th) k = Math.max(k, (E.fog || 1) * .8 + .15); return Math.min(1, k); };
  // Quanto lontano si vede NON è la gittata dell'arma. Dipende da che cosa si guarda — un carro allo scoperto si distingue a tre chilometri,
  // una squadra di fanti a uno, un tiratore appostato a mezzo — e solo in parte da chi guarda (ottiche buone, occhio nudo, ottiche rotte).
  // Poi contano il riparo, il movimento, la vampa di chi spara, la quota, il tempo e la notte, e che in mezzo non ci sia niente.
  G.sizeR = (e) => 3300 * Math.pow(e.ride ? .9 : e.d.sig, 1.15);
  G.seeK = (f) => clamp(Math.pow((f.d.opt || 900) / 1400, .6), .6, 1.4) * (f.optk ? .5 : 1);
  G.sightRange = (S, f, e) => { // a che distanza f scorge e, ora
    const M = S.map, tc = G.terrAt(M, e.x, e.y), fired = S.t - e.lastFire, rec = f.d.id === 'rec' || f.d.optics;
    let c = 1; if (e.inb) c = e.inb.bunker ? (fired < 5 ? .4 : .22) : fired < 5 ? .55 : .3; else if (e.tr) c = e.tr.lvl > 2 ? .3 : e.tr.lvl > 1 ? .38 : .52; else if (tc === 1) c = e.d.kind === 'inf' ? .4 : .5; else if (tc === 2) c = .58; else if (tc === 7) c = e.d.kind === 'inf' ? .45 : .7; else if (M.cov && M.cov.has(((e.x / 4) | 0) * 8192 + ((e.y / 4) | 0))) c = .65;
    if (rec) c = Math.pow(c, .6);                                      // gli esploratori scovano chi si nasconde
    let m = e.mv ? (e.d.kind === 'inf' ? 1.45 : e.ride ? 1.35 : 1.2) : 1;
    if (fired < 6) { const wk = e.lastW || 'mg'; m *= wk === 'shell' || wk === 'rocket' ? 2.2 : wk === 'gun' ? 1.7 : wk === 'auto' || wk === 'msl' || wk === 'rkt' ? 1.45 : 1.25; }   // la vampa tradisce chi spara
    const E = S.env || {}; if (E.dust && e.mv && (e.d.kind === 'veh' || e.ride) && tc !== 4 && tc !== 5 && tc !== 1) m *= 1 + .8 * E.dust;   // la polvere sollevata si vede da lontano
    const kh = clamp(1 + (M.hc[M.idx(f.x, f.y)] + eyeH(f) - M.hc[M.idx(e.x, e.y)] - 3) / 130, .88, 1.3);                            // dall'alto si vede più lontano, dal basso meno
    return Math.min(4500, G.sizeR(e) * G.seeK(f) * c * m * kh * G.floorVis(f) * (f.mv ? .8 : 1) * G.envMul(S, f));
  };
  function vision(S, dt = .3) {
    const U = S.units;
    for (const e of U) {
      if (!e.alive) continue;
      const air = e.d.kind === 'air'; let rate = 0, keep = false;
      for (const f of U) {
        if (!f.alive || f.side === e.side || f.d.jet) continue;
        const d = Math.hypot(f.x - e.x, f.y - e.y);
        if (air) { if (d < (f.d.airVis || 4200 * G.seeK(f) * G.envMul(S, f)) && (e.d.jet || G.los(S, f.x, f.y, e.x, e.y, eyeH(f), eyeH(e)))) { rate = 9 * S.detMul[f.side]; break; } continue; }
        const R = G.sightRange(S, f, e); if (d > R * 1.15) continue;
        if (!G.los(S, f.x, f.y, e.x, e.y, eyeH(f), eyeH(e))) continue;
        keep = true; if (d < R) { const r = (d < 120 ? 9 : 0.3 + 2.4 * (1 - d / R)) * S.detMul[f.side]; if (r > rate) rate = r; }
      }
      e.det = Math.max(0, Math.min(1.5, (e.det || 0) + (rate > 0 ? rate * dt : keep ? 0 : -.7 * dt)));
      const seen = e.det >= (e.spotted ? .35 : 1) && (rate > 0 || keep || e.det > .9);
      if (e.spotted && !seen) e.ghost = { x: e.x, y: e.y, t: S.t };
      if (seen) e.ghost = null;
      e.spotted = seen;
    }
  }

  function targeting(S) {
    const U = S.units;
    for (const u of U) {
      if (!u.alive || u.d.jet || !u.d.w.length) continue;
      u.engaged = false;
      if (u.hold || u.man || u.rout > 0 || u.cq || u.ride || (u.callT && u.callT - S.t < 3) || (u.dry && u.d.kind === 'air')) { u.wt.fill(null); continue; }
      const rb = G.floorRange(u), al = eyeH(u);
      for (let i = 0; i < u.d.w.length; i++) {
        const w = u.d.w[i]; if (w.ind) continue;
        if ((w.ammo && u.ammo[i] <= 0) || (u.gunk && i === 0)) { u.wt[i] = null; continue; }
        let best = null, bs = 0;
        for (const e of U) {
          if (!e.alive || e.side === u.side || !e.spotted || e.cq) continue;      // in una casa dove si combatte corpo a corpo non si tira: ci sono i propri
          const air = e.d.kind === 'air'; if (air ? !w.aa || (w.jetOnly && !e.d.jet) : !w.r) continue;
          const hard = !air && e.d.armor > 0; if (!air && ((w.hardOnly && !hard) || (w.softOnly && hard))) continue;
          const rng = (air ? (w.aaR || w.r) : w.r) * rb, d = Math.hypot(e.x - u.x, e.y - u.y); if (d > rng || d < w.min) continue;
          const ef = air ? w.aaDmg : hard ? apDmg(w, e, u.x, u.y) : w.dmg; if (ef <= .01) continue;
          if (!air && d > rng * .45 && d > G.sightRange(S, u, e) * 1.1) continue;   // da lontano si tira solo a ciò che si vede con le proprie ottiche
          if (!air && !G.los(S, u.x, u.y, e.x, e.y, al, eyeH(e))) continue;
          let sc = ef * (e.d.cost + 40) / (e.hp + 2) * (1.4 - d / rng); if (u.ord && u.ord.tgt === e) sc *= 6;
          if (sc > bs) { bs = sc; best = e; }
        }
        u.wt[i] = best; if (best && best.d.kind !== 'air') u.engaged = true;
      }
    }
  }

  // ---------- componenti dei mezzi, ostacoli, mine, fuoco ----------
  // Un mezzo colpito senza essere distrutto può perdere un cingolo o una ruota (fermo finché l'equipaggio non ripara: un minuto e mezzo,
  // meno con un camion dei rifornimenti accanto), le ottiche (vede e mira peggio) o l'arma principale.
  function comp(S, e, k) {
    if (!e.alive || e.d.kind !== 'veh' || e.d.depot) return;
    if (k === 'imm') { if (e.imm) return; e.imm = true; e.path = null; e.ord = null; e.job = null; }
    else if (k === 'opt') { if (e.optk) return; e.optk = true; }
    else { if (e.gunk || !e.d.w.length) return; e.gunk = true; e.fire = null; }
    e.fixT = 0; S.ev.push({ k: 'comp', u: e, c: k });
  }
  function trSeg(t) { if (t.p0) return [t.p0, t.p1]; const dx = -Math.sin(t.a), dy = Math.cos(t.a), L = (t.len || 20) / 2; return [{ x: t.x - dx * L, y: t.y - dy * L }, { x: t.x + dx * L, y: t.y + dy * L }]; }
  G.trSeg = trSeg;
  function fixTrench(S, t) { t.col = 0; t.blk = false; t.hits = []; S.ev.push({ k: 'trfix', t }); }
  function setObs(S, k, kind, side) { const M = S.map, t = M.terr[k]; if (t === 3 || t === 5 || t === 6 || t === 7 || t === 8 || t === 9) return false; S.obs.set(k, { k: kind, orig: t, side }); M.terr[k] = kind === 'teeth' ? 8 : 9; S.compDirty = true; S.ev.push({ k: 'obs', i: k, kind }); return true; }
  function clearObs(S, k, how) { const M = S.map, o = S.obs.get(k); if (!o) return; M.terr[k] = o.orig; S.obs.delete(k); S.compDirty = true; const c = M.center(k); S.ev.push({ k: 'obsclr', i: k, kind: o.k, x: c.x, y: c.y, how }); }
  // Mine: 'at' anticarro (solo i mezzi), 'ap' antiuomo (solo i fanti), 'mix' le seminate da razzi e missili (tutti). Chi le ha posate
  // conosce i varchi e non le fa scattare. Il nemico le scopre saltandoci sopra o con esploratori e genio; quelle note si aggirano.
  function addMine(S, k, side, kind) { const t = S.map.terr[k]; if (t === 3 || t === 6) return false; const m = S.mines.get(k); if (m) { if (m.side === side && m.k !== kind) m.k = 'mix'; return false; } S.mines.set(k, { side, k: kind, kn: false }); S.ev.push({ k: 'minelay', i: k, side }); return true; }
  function reveal(S, side, x, y, r, p) {
    const M = S.map, cx = (x / C) | 0, cy = (y / C) | 0, n = Math.ceil(r / C); let f = 0;
    for (let dy = -n; dy <= n; dy++) for (let dx = -n; dx <= n; dx++) { const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= M.gw || Y >= M.gh) continue; const k = Y * M.gw + X, m = S.mines.get(k); if (!m || m.side === side || m.kn || Math.hypot(dx, dy) * C > r || Math.random() > p) continue; m.kn = true; S.mk[side][k] = 1; f++; S.ev.push({ k: 'minekn', i: k, side }); }
    if (f) S.ev.push({ k: 'minefound', side, n: f, x, y }); return f;
  }
  function removeMine(S, k, boom) { const m = S.mines.get(k); if (!m) return; S.mines.delete(k); S.mk[1 - m.side][k] = 0; const c = S.map.center(k); S.ev.push({ k: 'mineclr', i: k, x: c.x, y: c.y, boom: !!boom }); }
  function cellEnter(S, u, k) {
    const M = S.map, veh = u.d.kind === 'veh' || !!u.ride;
    if (M.terr[k] === 9 && veh) clearObs(S, k, 'crush');
    if (!S.mines.size) return;
    if (u.d.mcl) { const cx = k % M.gw, cy = k / M.gw | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= M.gw || Y >= M.gh) continue; const kk = Y * M.gw + X, m = S.mines.get(kk); if (m && m.side !== u.side) removeMine(S, kk, true); } return; }
    const m = S.mines.get(k); if (!m || m.side === u.side) return;
    if (veh ? m.k === 'ap' : m.k === 'at') return;
    removeMine(S, k, false); const c = M.center(k);
    S.fx.push({ k: 'boom', x: c.x, y: c.y, r: veh ? 14 : 8, t: 0, dur: .6, wk: 'mine' });
    S.ev.push({ k: 'mine', u, x: c.x, y: c.y }); reveal(S, u.side, c.x, c.y, 45, .7);
    if (u.d.kind === 'veh') { const arm = u.d.armor; comp(S, u, 'imm'); hurt(S, u, arm >= 2 ? 2.5 + Math.random() * 2 : arm === 1 ? 4 + Math.random() * 3 : 5 + Math.random() * 4, 45, null); }
    else hurt(S, u, u.ride ? 3 + Math.random() * 3 : 1 + Math.random() * 2.2, 50, null);
  }
  function scatterMines(S, s) {
    const M = S.map, big = s.k === 'bm', R0 = big ? 150 : 55, p = big ? .45 : .3, cx = (s.x1 / C) | 0, cy = (s.y1 / C) | 0, n = Math.ceil(R0 / C); let c = 0;
    for (let dy = -n; dy <= n; dy++) for (let dx = -n; dx <= n; dx++) { const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= M.gw || Y >= M.gh || Math.hypot(dx, dy) * C > R0 || Math.random() > p) continue; if (addMine(S, Y * M.gw + X, s.side, 'mix')) c++; }
    S.ev.push({ k: 'minescat', x: s.x1, y: s.y1, r: R0, side: s.side, n: c });
  }
  // Fuoco: napalm, colpi incendiari, razzi termobarici, carburante. Brucia per decine di secondi: fa danni a chi resta dentro (meno ai
  // corazzati, niente a chi è nei bunker), semina il panico, incendia il bosco, e il fumo nero chiude la vista.
  function addBurn(S, x, y, r, dur) {
    for (const b of S.burns) if (Math.hypot(b.x - x, b.y - y) < 14) { b.dur = Math.max(b.dur - b.t, dur); b.t = 0; b.r = Math.max(b.r, r); return b; }
    const b = { id: S.nextId++, x, y, r, t: 0, dur }; S.burns.push(b); if (S.burns.length > 44) S.burns.shift();
    S.smokes.push({ x, y, r: r * .9, t: 0, dur: dur * .9, small: true, fire: true }); S.ev.push({ k: 'burn', b }); return b;
  }
  G.addBurn = addBurn;
  function burnTick(S) {
    const M = S.map;
    for (const b of S.burns) {
      b.t += 1;
      for (const u of S.units) {
        if (!u.alive || u.d.kind === 'air' || (u.inb && u.inb.bunker)) continue; const dx = u.x - b.x; if (dx > b.r || dx < -b.r || Math.hypot(dx, u.y - b.y) > b.r) continue;
        const arm = u.d.armor, k = u.d.kind === 'inf' ? (u.inb ? .25 : .42) : arm >= 2 ? .1 : arm === 1 ? .22 : .5, h0 = u.hp;
        u.hp -= k; u.lastHit = S.t; u.sup = Math.min(100, u.sup + 16 * S.supMul[u.side]); if (u.d.kind === 'inf') casualties(S, u, h0); if (u.hp <= 0) kill(S, u, null); else if (u.d.kind === 'veh' && Math.random() < (arm >= 2 ? .02 : arm === 1 ? .05 : .12)) ignite(S, u, null);
      }
      for (let q = 0; q < 2; q++) { const a = Math.random() * 6.283, r = Math.random() * b.r, x = clamp(b.x + Math.cos(a) * r, 1, W - 1), y = clamp(b.y + Math.sin(a) * r, 1, H - 1), i = M.idx(x, y);
        if (M.terr[i] === 1) { const c = M.center(i); M.terr[i] = 0; M.oh[i] = 0; if (M.vd) M.vd[i] = 0; S.lv = (S.lv || 0) + 1; S.cleared.push(i); S.ev.push({ k: 'clear', i, x: c.x, y: c.y, burn: 1 }); }
        if (S.mines.has(i) && Math.random() < .3) removeMine(S, i, true); }
      for (const bl of S.blds) if (!bl.dead && !bl.bunker && Math.abs(bl.x - b.x) < b.r && Math.hypot(bl.x - b.x, bl.y - b.y) < b.r) { bl.hp -= .45; if (bl.hp <= 0) collapse(S, bl, null); }
    }
    if (S.burns.length && S.burns.some(b => b.t >= b.dur)) S.burns = S.burns.filter(b => b.t < b.dur);
  }

  function hurt(S, e, dm, sup, src) {
    e.lastHit = S.t;
    if (e.inb) { const k = e.inb.bunker ? .22 : .6; dm *= k; sup *= e.inb.bunker ? .35 : .6; }
    if (e.tr) { let k = e.tr.lvl > 2 ? .3 : e.tr.lvl > 1 ? .45 : .7; k += (.8 - k) * (e.tr.col || 0); dm *= k; sup *= k + .1; }   // una trincea franata ripara poco
    if (e.ride) { dm *= 1.3; if (dm > 0) G.orderDismount(S, [e]); }      // colpito il mezzo, gli uomini saltano giù
    if (e.d.kind === 'veh' && dm > 1 && e.hp > dm) { sup += 16 + dm * 4; if (e.d.armor > 0 && S.t - (e.smkT || -99) > 40) e.smkReq = S.t + .6; }   // colpo incassato: l'equipaggio si spaventa e fa fumo
    sup *= S.supMul[e.side];
    if (e.d.kind !== 'air') e.sup = Math.min(100, e.sup + sup * (e.d.kind === 'inf' && G.inCover(S.map, e) ? .6 : 1));
    if (dm <= 0) return;
    const h0 = e.hp; e.hp -= dm; e.lastDm = dm; if (e.d.kind === 'inf') casualties(S, e, h0);
    if (e.hp <= 0) kill(S, e, src);
    else if (e.d.kind === 'veh' && dm > 1.2 && e.hp < e.d.hp * .45 && Math.random() < .3) ignite(S, e, src);
    if (e.alive && e.d.kind === 'veh' && e.d.speed > 0 && e.hp < e.d.hp * .5 && !e.ret && S.t - e.manT > 30) e.retReq = 'dmg';   // malconcio: va a farsi riparare
  }
  // Ogni punto di forza di una squadra è un uomo. Chi cade è ferito sei volte su dieci (mai se viaggiava sul camion):
  // resta a terra e perde sangue, finché un compagno non lo trascina al riparo e lo medica, o i barellieri lo portano via.
  // Stati: 0 a terra allo scoperto, 1 trascinato, 2 al riparo in cura, 3 stabilizzato, 4 in barella.
  function casualties(S, e, h0) {
    const n = Math.min(Math.ceil(h0), e.d.hp) - Math.max(0, Math.ceil(e.hp)); if (n <= 0) return;
    for (let i = 0; i < n; i++) {
      if (Math.random() > .6 || S.wnd.length >= 140) continue;
      const a = Math.random() * 6.283, r = e.inb || e.tr ? 0 : 2 + Math.random() * 6, cov = !!(e.inb || e.tr);
      S.wnd.push({ id: S.nextId++, x: e.x + Math.cos(a) * r, y: e.y + Math.sin(a) * r, side: e.side, u: e, t: 75 + Math.random() * 60, t0: 0, st: cov ? 2 : 0, c: cov ? 15 : 0, hx: 0, hy: 0, b: e.inb || null, help: false, team: null, med: false, face: Math.random() * 6.283 });
      S.stats[e.side].wn++; S.ev.push({ k: 'wound', u: e, x: e.x, y: e.y });
    }
  }
  const release = w => { if (w.help) { w.help = false; const h = w.hb || w.u; if (h.busy > 0) h.busy--; w.hb = null; } };
  // Il riparo più vicino per un ferito: l'edificio o la trincea della squadra, un bosco o un cortile entro 40 m, altrimenti qualche metro dietro la squadra.
  function coverNear(S, w, u) {
    if (u.inb) return { x: u.inb.x, y: u.inb.y }; if (u.tr) return { x: u.tr.x, y: u.tr.y };
    const M = S.map; let best = null, bd = 1e9;
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = w.x + dx * C, y = w.y + dy * C; if (x < 5 || y < 5 || x > W - 5 || y > H - 5) continue;
      const c = G.terrAt(M, x, y); if (c !== 1 && c !== 2) continue; const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = M.center(M.idx(x, y)); }
    }
    return best || { x: clamp(u.x + (u.side ? 14 : -14), 5, W - 5), y: clamp(u.y + (Math.random() - .5) * 8, 5, H - 5) };
  }
  function wounded(S, dt) {
    const L = S.wnd; if (!L.length) return; let gone = false;
    for (const w of L) {
      // Soccorre la squadra del ferito, se è ancora nei paraggi (chi avanza lascia indietro un uomo); altrimenti la fanteria amica più vicina.
      let u = w.hu && w.hu.alive ? w.hu : w.u, near = u.alive && u.rout <= 0 && !u.ride && Math.hypot(u.x - w.x, u.y - w.y) < 220;
      if (!near && w.st < 3 && (w.c2 = (w.c2 || 0) + dt) > 2) {
        w.c2 = 0; release(w); let bd = 70; w.hu = null;
        for (const f of S.units) { if (!f.alive || f.side !== w.side || f.d.kind !== 'inf' || f.rout > 0 || f.ride) continue; const d = Math.hypot(f.x - w.x, f.y - w.y); if (d < bd) { bd = d; w.hu = f; } }
        if (w.hu) { u = w.hu; near = true; }
      }
      w.t0 += dt; w.t -= dt * (w.st === 4 ? 0 : w.st === 3 ? .03 : w.st === 2 ? .5 : 1);      // medicato regge a lungo, ma torna in linea solo se lo raccolgono i sanitari
      if (w.t <= 0) { w.dead = gone = true; release(w); S.stats[w.side].wdead++; S.ev.push({ k: 'wdead', w, x: w.x, y: w.y }); continue; }
      if (w.done) { gone = true; continue; }
      if (w.st === 3 && !w.team && (w.ts = (w.ts || 0) + dt) > 240) { w.done = gone = true; S.stats[w.side].wsaved++; S.ev.push({ k: 'wsaved', w, x: w.x, y: w.y, back: false, rear: true }); continue; }
      if (w.st === 0) {
        // Un compagno esce a prenderlo, se la squadra è lì e non è inchiodata; sotto il fuoco prima lancia un fumogeno.
        if (!near || u.cq) { w.c = 0; continue; }
        if ((w.c += dt) < 2.5) continue;
        if (u.sup >= 60) { w.c = 1; continue; }
        if (u.sup >= 25 && S.t - u.smk > 50) { u.smk = S.t; S.smokes.push({ x: w.x, y: w.y, r: 16, t: 0, dur: 28, small: true }); S.ev.push({ k: 'smoke', x: w.x, y: w.y, small: true }); }
        const p = coverNear(S, w, u); w.hx = p.x; w.hy = p.y; w.st = 1; w.help = true; w.hb = u; u.busy++; S.ev.push({ k: 'wdrag', w, x: w.x, y: w.y });
      } else if (w.st === 1) {
        if (!near) { w.st = 0; w.c = 0; release(w); continue; }
        const dx = w.hx - w.x, dy = w.hy - w.y, d = Math.hypot(dx, dy), sp = (u.sup > 40 ? .8 : 1.3) * dt;
        if (d <= sp) { w.x = w.hx; w.y = w.hy; w.st = 2; w.c = 15; } else { w.x += dx / d * sp; w.y += dy / d * sp; w.face = Math.atan2(-dy, -dx); }
      } else if (w.st === 2) {
        // Primo soccorso: quindici secondi con un compagno accanto, meno della metà se c'è un mezzo sanitario vicino.
        if (!near) { release(w); continue; }
        if (!w.help) { w.help = true; w.hb = u; u.busy++; }
        if ((w.c -= dt * (w.med ? 2.5 : 1)) <= 0) { w.st = 3; release(w); S.ev.push({ k: 'wstab', w, x: w.x, y: w.y }); }
      }
    }
    if (gone) S.wnd = L.filter(w => !w.dead && !w.done);
  }
  // Barellieri: escono dal mezzo sanitario fermo, raccolgono il ferito, lo riportano e lo curano a bordo.
  // Chi è curato torna alla sua squadra, se c'è ancora; altrimenti è evacuato.
  function medics(S, dt) {
    for (const m of S.units) {
      if (!m.alive || !m.d.med || !m.teams || !m.teams.length) continue;
      const T = m.teams;
      for (let i = T.length - 1; i >= 0; i--) {
        const tm = T[i], w = tm.w;
        if (w.dead || w.done) { T.splice(i, 1); continue; }
        if (tm.ph === 0) {
          const dx = w.x - tm.x, dy = w.y - tm.y, d = Math.hypot(dx, dy), sp = 2.6 * dt; tm.face = Math.atan2(dy, dx);
          if (d <= sp + 1) { tm.ph = 1; w.st = 4; release(w); } else { tm.x += dx / d * sp; tm.y += dy / d * sp; }
        } else if (tm.ph === 1) {
          const dx = m.x - tm.x, dy = m.y - tm.y, d = Math.hypot(dx, dy), sp = 1.9 * dt; tm.face = Math.atan2(dy, dx);
          if (d <= sp + 3) { tm.ph = 2; tm.c = 12; w.x = m.x; w.y = m.y; } else { tm.x += dx / d * sp; tm.y += dy / d * sp; w.x = tm.x; w.y = tm.y; }
        } else if ((tm.c -= dt) <= 0) {
          w.done = true; S.stats[w.side].wsaved++; const u = w.u, back = u.alive && u.hp < u.d.hp;
          if (back) u.hp = Math.min(u.d.hp, u.hp + 1);
          S.ev.push({ k: 'wsaved', w, x: m.x, y: m.y, back }); T.splice(i, 1);
        }
      }
    }
  }
  // Scontro dentro un edificio: gli assalitori (fino a tre squadre) contro chi lo tiene. Si combatte stanza per stanza,
  // piano per piano: chi difende vale di più, e più l'edificio è alto più costa prenderlo. Finisce quando una parte cade,
  // cede o si ritira; allora la prima squadra d'assalto occupa l'edificio.
  function joinCq(S, b, u) {
    let q = b.cq; if (!q) { q = b.cq = { b, att: [], t: 0, fx: 0, fl: 1 }; S.cqs.push(q); S.ev.push({ k: 'cqb', b, x: b.x, y: b.y, start: 1, side: u.side }); }
    if (q.att.indexOf(u) < 0 && q.att.length < 3) { q.att.push(u); u.cq = q; u.path = null; }
  }
  function melee(S, e, dm, src) {
    e.lastHit = e.lastFire = S.t; e.sup = Math.min(84, e.sup + dm * 14);
    const h0 = e.hp; e.hp -= dm; casualties(S, e, h0);
    if (e.hp <= 0) kill(S, e, src); else if (e.hp < e.d.hp * .3 && Math.random() < dm * .5) e.sup = 100;      // i superstiti cedono
  }
  function closeCombat(S, dt) {
    for (let i = S.cqs.length - 1; i >= 0; i--) {
      const q = S.cqs[i], b = q.b, df = b.occ;
      q.att = q.att.filter(u => u.alive && u.cq === q && u.rout <= 0);
      const over = () => { for (const u of q.att) u.cq = null; if (df && df.cq === q) df.cq = null; b.cq = null; S.cqs.splice(i, 1); };
      if (b.dead || !q.att.length) { if (!b.dead && df && df.alive) S.ev.push({ k: 'cqend', b, x: b.x, y: b.y, side: df.side, held: 1 }); over(); continue; }
      if (!df || !df.alive || df.rout > 0 || df.inb !== b) {
        const u = q.att[0]; over();
        if (!b.dead && !b.occ) { u.inb = b; b.occ = u; u.x = b.x; u.y = b.y; S.ev.push({ k: 'cqend', b, x: b.x, y: b.y, side: u.side, u }); }
        continue;
      }
      df.cq = q; q.t += dt;
      let A = 0; for (const u of q.att) A += u.hp / 10 * ST_ACC[u.st];
      const D = df.hp / 10 * (1.3 + .1 * (b.fl - 1)) * ST_ACC[df.st], k = .34 * dt / (A + D + .05);
      melee(S, df, k * A, q.att[0]); for (const u of q.att) melee(S, u, k * D * 1.15 / q.att.length, df);
      q.fl = 1 + Math.min(b.fl - 1, Math.floor((1 - Math.max(0, df.hp) / df.d.hp) * b.fl));
      if ((q.fx -= dt) <= 0) { q.fx = .2 + Math.random() * .45; S.ev.push({ k: 'cqb', b, x: b.x, y: b.y, g: Math.random() < .22 }); }
    }
  }

  // Un mezzo prende fuoco: per le schegge roventi e l'onda d'urto di un colpo caduto vicino, o per un colpo che lo ha passato. L'equipaggio prova a
  // spegnere (nei corazzati c'è l'impianto antincendio); se non ci riesce, dopo qualche secondo il fuoco arriva al carburante e alle munizioni.
  function ignite(S, e, src) {
    if (!e.alive || e.brn || e.d.kind !== 'veh' || e.d.depot) return; const a = e.d.armor, dur = 5 + Math.random() * (a ? 9 : 6);
    e.brn = { t: 0, dur, out: Math.random() < (a >= 2 ? .45 : a === 1 ? .3 : .12) ? dur * (.4 + .5 * Math.random()) : 0, src: src && src.side !== undefined ? src : null }; S.ev.push({ k: 'ignite', u: e });
  }
  G.igniteExt = ignite;
  function burnUnit(S, u, dt) {
    const b = u.brn; b.t += dt; u.sup = Math.max(u.sup, 40); u.lastHit = S.t;
    if (b.out && b.t >= b.out) { u.brn = null; u.hp = Math.max(.5, u.hp - .8); S.ev.push({ k: 'fireout', u }); return; }
    if (b.t >= b.dur) kill(S, u, b.src && b.src.alive !== undefined ? b.src : null, true);
  }
  // Sul ponte si sta sulla carreggiata: chi è finito di lato (una pedina messa lì, un fante che taglia) rientra, un passo alla volta.
  function onBridge(M, u, dt) { const bi = M.brAx[M.idx(u.x, u.y)]; if (!bi) return; const b = M.brs[bi - 1], rx = u.x - b.x, ry = u.y - b.y, t = rx * b.dx + ry * b.dy; let s = ry * b.dx - rx * b.dy;
    const m = u.d.kind === 'veh' || u.mnt ? b.lv : b.li, hard = b.li + 0.6; if (Math.abs(s) <= m) return;
    s = Math.sign(s) * (Math.abs(s) > hard ? hard : Math.max(m, Math.abs(s) - Math.max(0.4, 9 * dt))); u.x = b.x + b.dx * t - b.dy * s; u.y = b.y + b.dy * t + b.dx * s; } // oltre il parapetto non ci sta nessuno nemmeno per un istante: subito sul marciapiede, poi verso la carreggiata
  // Una campata che cade: le celle sotto tornano acqua, chi c'era sopra va giù con lei, le rive non sono più unite da lì.
  G.cutBridge = function (S, ref, span) { const M = S.map; if (!M.brs) return 0; const bi = M.brs.findIndex((b) => b.ref === ref || b === ref); if (bi < 0) return 0; const b = M.brs[bi]; if (b.down[span]) return 0; b.down[span] = true;
    const sl = b.L / b.n, pad = Math.max(1, (12 - sl) / 2 + 1), t0 = -b.L / 2 + span * sl - pad, t1 = t0 + sl + 2 * pad; let nc = 0; // un elemento corto spezza comunque il passaggio: almeno una cella
    for (let k = 0; k < M.terr.length; k++) { if (M.brAx[k] !== bi + 1 || M.terr[k] !== 5) continue; const c = M.center(k), t = (c.x - b.x) * b.dx + (c.y - b.y) * b.dy; if (t < t0 || t > t1) continue; M.terr[k] = 3; M.oh[k] = 0; nc++; }
    if (!nc) return 0; S.lv = (S.lv || 0) + 1; if (M.recomp) M.recomp(); S.compDirty = false; S.compT = S.t;
    for (const u of S.units) { if (!u.alive || u.d.kind === 'air') continue; const k = M.idx(u.x, u.y); if (M.brAx[k] === bi + 1 && M.terr[k] === 3) { kill(S, u, null); S.ev.push({ k: 'fell', u }); }
      else if (u.path && u.ord && !u.ord.tgt && !u.drv) { const o = u.ord; u.path = null; try { G.order(S, [u], o.k, o.x, o.y); } catch (e) { u.ord = null; } } } // chi aveva la strada per di lì ne cerca un'altra
    S.ev.push({ k: 'bridge', x: b.x + b.dx * (t0 + t1) / 2, y: b.y + b.dy * (t0 + t1) / 2, span }); return nc; };
  function kill(S, e, src, fire) {
    e.alive = false; e.hp = 0; leave(e); e.brn = null;
    if (e.teams) { for (const tm of e.teams) { tm.w.team = null; if (tm.w.st === 4) tm.w.st = 3; } e.teams = []; }
    S.stats[e.side].lost++; S.stats[e.side].lostVal += e.d.cost;
    if (src) { src.kills++; S.stats[src.side].kills++; }
    if (S.opts.mode === 'kill') S.score[1 - e.side] += e.d.cost;
    S.fx.push({ k: 'boom', x: e.x, y: e.y, r: e.d.kind === 'inf' ? 12 : 38, t: 0, dur: .8, veh: e.d.kind === 'veh' });
    if (e.d.kind === 'veh') { S.decals.push({ x: e.x, y: e.y, r: 5, wreck: 1, t: S.t }); if (S.decals.length > 220) S.decals.shift(); addFire(S, e.x, e.y, 150 + Math.random() * 120, 1, true); }
    // Come muore un mezzo: le munizioni a bordo esplodono (la torretta salta), brucia, oppure resta fermo e fumante con i portelli aperti.
    // I camion dei rifornimenti portano carburante e munizioni: esplodono e incendiano attorno.
    let how = '';
    if (e.d.kind === 'veh') how = e.d.depot ? 'depot' : e.d.stock ? 'fuel' : e.d.mag && (fire ? Math.random() < .8 : Math.random() < (e.d.w[0] && e.d.w[0].ind && e.ammo[0] > 0 ? .8 : .45 + Math.min(.3, (e.lastDm || 0) * .05))) ? 'cook' : fire || Math.random() < .8 ? 'burn' : 'ko';
    // Poi una o due esplosioni secondarie: il carburante, le munizioni rimaste, le bombole. Anche chi sembrava solo fermo e fumante finisce così.
    if (e.d.kind === 'veh' && how !== 'depot') { const n2 = Math.random() < .55 ? 2 : 1; let t = S.t + (how === 'ko' ? 4 + Math.random() * 6 : 1.8 + Math.random() * 3.5); for (let i = 0; i < n2; i++) { S.secs.push({ t, u: e, x: e.x, y: e.y, i, n: n2 }); t += 2.5 + Math.random() * 6.5; } }
    S.ev.push({ k: 'dead', u: e, x: e.x, y: e.y, how });
    if (how === 'fuel') { blast(S, e.x, e.y, G.FUELBOOM, 2, src); addBurn(S, e.x, e.y, 16, 22); }
    else if (how === 'cook') blast(S, e.x, e.y, G.COOK, 2, src);
    if (e.d.depot) { blast(S, e.x, e.y, G.DEPBOOM, 2, src); for (let i = 0; i < 5; i++) addFire(S, e.x + (Math.random() - .5) * 40, e.y + (Math.random() - .5) * 40, 40 + Math.random() * 40, 1.4); S.ev.push({ k: 'depboom', x: e.x, y: e.y, side: e.side }); }
  }

  function addFire(S, x, y, dur, s, wreck, gen) { S.fires.push({ x, y, t: 0, dur, s, wreck: !!wreck, gen: gen || 0 }); if (S.fires.length > 64) S.fires.shift(); }

  // Un edificio che crolla ferisce e butta fuori chi lo occupa; resta un cumulo di macerie.
  function collapse(S, b, src) {
    const u = b.occ; b.dead = true; b.hp = 0; b.occ = null; b.dt = S.t;
    // Il cumulo di macerie occupa la pianta e, per i palazzi alti, si riversa sulle strade vicine: i mezzi non passano più finché il genio non sgombera.
    const M = S.map, sp = b.bunker ? 0 : b.tw || b.fl >= 8 ? 2 : b.fl >= 3 ? 1 : 0, gw = M.gw;
    for (const ci of b.cells || []) if (M.terr[ci] === 6) { M.terr[ci] = 2; setDeb(S, ci, 2); }
    if (sp) for (const ci of b.cells || []) { const cx = ci % gw, cy = ci / gw | 0;
      for (let dy = -sp; dy <= sp; dy++) for (let dx = -sp; dx <= sp; dx++) { const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= gw || Y >= M.gh) continue; const k = Y * gw + X, t = M.terr[k];
        if ((t === 0 || t === 2 || t === 4 || t === 5) && Math.random() < .8 - .2 * Math.max(Math.abs(dx), Math.abs(dy))) setDeb(S, k, t); } }
    S.compDirty = true;
    S.lv = (S.lv || 0) + 1;
    S.fx.push({ k: 'collapse', x: b.x, y: b.y, r: 14 + b.fl * 4, t: 0, dur: 1.4 });
    if (Math.random() < .12) addFire(S, b.x, b.y, 35 + Math.random() * 25, 1 + b.fl * .25); // un crollo è polvere e macerie: il fuoco, solo qualche volta
    S.ev.push({ k: 'collapse', b, x: b.x, y: b.y });
    if (u && u.alive) { u.inb = null; hurt(S, u, 1.5 + Math.random() * 2.5, 45, src); }
  }

  // I colpi grossi diradano il bosco: la cella torna terreno aperto, senza più copertura.
  function clearForest(S, x, y, rad, p) {
    const M = S.map, terr = M.terr;
    for (let cy = y - rad; cy <= y + rad; cy += C) for (let cx = x - rad; cx <= x + rad; cx += C) {
      if (cx < 0 || cy < 0 || cx >= W || cy >= H) continue;
      const i = M.idx(cx, cy); if (terr[i] !== 1 || Math.random() > p) continue;
      const c = M.center(i); if (Math.hypot(c.x - x, c.y - y) > rad + 6) continue;
      terr[i] = 0; M.oh[i] = 0; S.lv = (S.lv || 0) + 1; S.cleared.push(i); S.ev.push({ k: 'clear', i, x: c.x, y: c.y });
      if (Math.random() < dryK(S) * .12) addFire(S, c.x, c.y, 12 + Math.random() * 20, .7, false, 1); // il legno verde non prende fuoco per una granata: solo nei paesi aridi, e di rado
    }
  }
  // Quanto brucia il paese: quasi niente dove è verde o bagnato, molto nella stagione secca.
  const dryK = (S) => { const d = S.env && S.env.dry !== undefined ? S.env.dry : .25; return Math.min(1, Math.pow(d / .6, 3)); };

  function blast(S, x, y, w, side, src) {
    S.fx.push({ k: 'boom', x, y, r: w.blast, t: 0, dur: .7, wk: w.kind, veh: w.nofx || undefined, sx: src && !w.ind && src.alive !== undefined ? src.x : undefined, sy: src && !w.ind ? src.y : undefined });   // sx, sy: da dove viene un colpo a tiro teso
    S.decals.push({ x, y, r: w.blast * .32, t: S.t, big: w.blast >= 55 }); if (S.decals.length > 220) S.decals.shift();
    S.ev.push({ k: 'boom', x, y, big: w.blast >= 55 });
    // Quanto fa male un colpo caduto vicino dipende da cosa è e da chi c'è. Tre fasce attorno al punto d'arrivo: il centro (un ottavo
    // del raggio delle schegge, almeno 3 m) dove conta come un colpo in pieno; l'onda d'urto (un terzo del raggio) che scuote e
    // danneggia anche i corazzati se la carica è grossa, strappa cingoli e acceca le ottiche; le schegge, fitte vicino e rade lontano
    // (calano col quadrato della distanza): falciano la fanteria in piedi, molto meno quella a terra o al riparo, bucano camion e
    // blindati leggeri, ai carri non fanno niente.
    const M = S.map, R = w.blast, core = Math.max(3, R * .12), near = Math.max(core + 1, R * .32);
    for (const e of S.units) {
      if (!e.alive || e.side === side || e.d.kind === 'air') continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d > R) { if (R >= 55 && e.d.kind === 'veh' && d < R * 1.7) { e.sup = Math.min(100, e.sup + 20 * (1 - (d - R) / (R * .7)) * S.supMul[e.side]); e.lastHit = S.t; } continue; }
      const q = d / R, arm = e.d.armor; let dm = 0;
      if (e.d.kind === 'veh' && arm > 0) {
        const pf = w.pen >= arm ? 1 : w.pen === arm - 1 ? .3 : R >= 55 ? .12 : 0;
        if (d <= core) dm = w.ap * pf;
        else if (d <= near) dm = w.ap * pf * .55 * (1 - (d - core) / (near - core));
        else if (arm === 1 && (w.pen >= 1 || R >= 28)) dm = Math.max(w.pen >= 1 ? w.ap * .1 * (1 - q) : 0, .5 * Math.min(1, R / 55) * (1 - q));
        else if (arm === 2 && R >= 38 && d <= R * .6) dm = .35 * Math.min(1.4, R / 60) * (1 - q);                          // l'onda d'urto di un grosso calibro scuote anche un carro
        if (d <= near && R >= 28 && !w.gren) { const pc = (1 - d / near) * Math.min(1, R / 60) * (arm >= 3 ? .5 : arm === 2 ? .7 : 1); if (Math.random() < pc * .55) comp(S, e, 'imm'); if (Math.random() < pc * .35) comp(S, e, 'opt'); }
      } else if (e.d.kind === 'veh') {
        dm = w.dmg * (d <= core ? 1.2 : Math.pow(1 - q, 1.3)); if (d <= near && R >= 16 && Math.random() < .4) comp(S, e, 'imm');
      } else {
        dm = w.dmg * (d <= core ? 1.15 : Math.pow(1 - q, 1.7)) * (e.ride ? 1.2 : e.mv ? 1.25 : .85) * (G.inCover(M, e) ? .5 : 1) * (w.gren && (e.inb || e.tr) ? 2.2 : 1) * (w.bb && e.inb && e.inb.bunker ? 4 : 1);
        if (e.tr && d < 6 && !w.gren) dm *= 2.2;                                   // caduto proprio dentro la trincea
      }
      hurt(S, e, dm, w.sup * (1 - .7 * q), src);
      // Schegge roventi nei serbatoi, nei pneumatici, nel vano motore: più il colpo è grosso e vicino, più è facile che il mezzo prenda fuoco.
      if (e.alive && e.d.kind === 'veh' && !w.gren && !w.nofx && R >= 14) { const E = Math.min(1.5, R / 55), k = 1 - q; if (Math.random() < (arm === 0 ? .42 * E * Math.pow(k, 1.2) : arm === 1 ? .24 * E * Math.pow(k, 1.6) : arm === 2 ? (d <= near * 1.5 ? .13 * E * k : 0) : d <= near ? .07 * E : 0) + (w.burn ? .3 * k : 0)) ignite(S, e, src); }
    }
    // Trincee: un colpo grosso sul tracciato fa franare le pareti. Chi è dentro resta sepolto o scoperto; il tratto franato ripara
    // poco e, se crolla del tutto, non si può più occupare finché non lo si riscava (a mano un minuto e più, con l'escavatore pochi secondi).
    if (R >= 28 && !w.gren) { const hr = Math.max(5, R * .2);
      for (const t of S.trenches) {
        if (t.lvl < 2 || Math.abs(t.x - x) > hr + 30) continue;
        const [a, b] = trSeg(t), vx = b.x - a.x, vy = b.y - a.y, l2 = vx * vx + vy * vy || 1, sp = clamp(((x - a.x) * vx + (y - a.y) * vy) / l2, 0, 1), dd = Math.hypot(a.x + vx * sp - x, a.y + vy * sp - y); if (dd > hr) continue;
        const k = clamp(R / 75, .3, 1) * (1 - .5 * dd / hr), o = t.occ; t.col = Math.min(1, (t.col || 0) + k); (t.hits || (t.hits = [])).push({ s: sp, k, w: clamp(R * .09, 2.5, 7) }); if (t.hits.length > 5) t.hits.shift();
        if (o && o.alive && dd < hr * .8) { const h0 = o.hp; o.hp -= (.5 + Math.random() * 1.6) * k; casualties(S, o, h0); o.sup = Math.min(100, o.sup + 35); if (o.hp <= 0) kill(S, o, src); }
        if (t.col >= 1) t.blk = true;
        S.ev.push({ k: 'trcol', t, x, y, blk: !!t.blk });
      } }
    // Filo spinato strappato dalle esplosioni, denti di drago spezzati solo da un colpo grosso in pieno, mine fatte brillare.
    if (S.obs.size || S.mines.size) { const r2 = Math.max(6, R * .28), n = Math.ceil(r2 / C), cx = (x / C) | 0, cy = (y / C) | 0;
      for (let dy = -n; dy <= n; dy++) for (let dx = -n; dx <= n; dx++) { const X = cx + dx, Y = cy + dy, dc = Math.hypot(dx, dy) * C; if (X < 0 || Y < 0 || X >= M.gw || Y >= M.gh || dc > r2 + 5) continue; const k = Y * M.gw + X, o = S.obs.get(k);
        if (o && (o.k === 'wire' ? R >= 16 : R >= 55 && dc < 9)) clearObs(S, k, 'blast');
        if (R >= 30 && S.mines.has(k) && Math.random() < .7) removeMine(S, k, true); } }
    for (const b of S.blds) {
      if (b.dead) continue;
      const d = Math.hypot(b.x - x, b.y - y) - Math.max(b.w, b.h) * .35; if (d > w.blast) continue;
      const bf = b.bunker ? (w.bb || (w.kind === 'bm' || w.kind === 'cm' || w.kind === 'hgv' ? 3.5 : w.pen >= 3 ? .35 : w.pen >= 2 ? .12 : .04)) : 1;
      b.hp -= (w.dmg + w.ap * .3) * (1 - .75 * Math.max(0, d) / w.blast) * bf;
      if (b.hp <= 0) { collapse(S, b, src); continue; }
      if (b.bunker) continue;
      // Danni per gradi: prima annerito e in fiamme, poi sventrato con i piani alti crollati.
      const st = b.hp < b.max * .33 ? 2 : b.hp < b.max * .66 ? 1 : 0;
      if (st > b.st) {
        b.st = st; if (st === 2) { b.fl = Math.max(1, Math.ceil(b.fl0 / 2)); for (const ci of b.cells || []) S.map.oh[ci] = Math.round(b.fl * 3.1 + 1); S.lv = (S.lv || 0) + 1; }
        S.fx.push({ k: 'collapse', x: b.x, y: b.y, r: 8 + b.fl0 * 2, t: 0, dur: 1, part: 1 });
        if (Math.random() < (w.inc || w.burn ? .85 : .06)) { addFire(S, b.x, b.y, 20 + Math.random() * 25, .8 + b.fl0 * .15); S.fires[S.fires.length - 1].b = b; } // un palazzo colpito brucia se il colpo è incendiario; con l'esplosivo, di rado
        S.ev.push({ k: 'bdmg', b, x: b.x, y: b.y });
      }
    }
    if (w.blast >= 36) clearForest(S, x, y, w.blast * .5, w.blast >= 55 ? .6 : .3);
    if (w.blast >= 55 && Math.random() < .03 + .09 * dryK(S)) addFire(S, x, y, 12 + Math.random() * 14, .9); // una granata pesante accende l'erba solo dove è secca
  }

  function impact(S, s) {
    const w = s.w;
    if (s.k === 'icpt') { // l'intercettore raggiunge il colpo nemico: se lo prende, il colpo esplode in aria e non arriva
      const T = s.tgtS; T.eng = Math.max(0, (T.eng || 1) - 1);
      if (s.hit && !T.done) {
        T.done = true; T.dead = true; const f = Math.min(1, T.t / T.dur);
        S.ev.push({ k: 'icpt', side: s.side, T, f, x: T.x0 + (T.x1 - T.x0) * f, y: T.y0 + (T.y1 - T.y0) * f, wk: T.k, by: s.src });
        S.stats[s.side].icpt = (S.stats[s.side].icpt || 0) + 1;
      } else if (!s.hit) S.ev.push({ k: 'icptmiss', side: s.side, T, by: s.src });
      return;
    }
    if (s.smoke) { S.smokes.push({ x: s.x1, y: s.y1, r: 85, t: 0, dur: 45 }); S.ev.push({ k: 'smoke', x: s.x1, y: s.y1 }); return; }
    if (w.ind) {
      if (s.mine) { scatterMines(S, s); return; }
      if (s.cl) { for (const c of s.cl) for (let i = 0; i < (w.sub || 1); i++) { const a = Math.random() * 6.283, r = i ? 22 + Math.random() * 50 : 0; blast(S, clamp(c.x + Math.cos(a) * r, 5, W - 5), clamp(c.y + Math.sin(a) * r, 5, H - 5), w, s.side, s.src); } return; }
      blast(S, s.x1, s.y1, s.inc ? (w._inc || (w._inc = Object.assign({}, w, { dmg: w.dmg * .45, ap: w.ap * .3, blast: w.blast * .6, burn: null, inc: 1 }))) : w, s.side, s.src);
      const bn = s.inc ? (w.blast >= 55 ? [30, 30] : [22, 24]) : w.burn; if (bn) addBurn(S, s.x1, s.y1, bn[0], bn[1]);
      return;
    }
    const e = s.tgt; if (!e.alive) return;
    // I missili guidati sul filo o sul fascio laser vanno tenuti sul bersaglio fino all'impatto: se chi li guida muore o lo perde di vista, mancano.
    if (s.hit && s.guide) { const o = s.src; if (!o.alive || o.rout > 0 || !G.los(S, o.x, o.y, e.x, e.y, eyeH(o), eyeH(e))) s.hit = false; }
    if (!s.air && e.d.armor === 0 && w.blast) { blast(S, s.x1, s.y1, w, s.side, s.src); return; }
    if (s.hit) {
      let dm = s.air ? w.aaDmg : e.d.armor > 0 ? apDmg(w, e, s.x0, s.y0) : w.dmg * (e.d.kind === 'inf' && G.inCover(S.map, e) && !s.flank ? .6 : 1);
      if (s.flank) { dm *= e.inb ? 1.3 : e.tr ? 1.8 : 1; e.sup = Math.min(100, e.sup + 6); }
      // l'effetto del colpo a segno: passa, ammacca o rimbalza; anche le raffiche lasciano il segno, una sì e una no
      if (w.kind !== 'mg' && w.kind !== 'auto') { S.fx.push({ k: 'hit', x: e.x, y: e.y, t: 0, dur: .35, pen: dm > .5, ric: e.d.armor > 0 && dm < .12, wk: w.kind, x0: s.x0, y0: s.y0, e, cal: w.dmg }); S.ev.push({ k: 'boom', x: e.x, y: e.y, big: false }); }
      else if (!s.air && Math.random() < (w.kind === 'auto' ? .75 : .4)) S.fx.push({ k: 'hit', x: e.x, y: e.y, t: 0, dur: .2, pen: false, lite: true, ric: e.d.armor > 0 && dm < .12, wk: w.kind, x0: s.x0, y0: s.y0, e, cal: w.dmg });
      hurt(S, e, dm, w.sup * (dm > 0 ? 1 : .25), s.src);
      if (e.alive && e.d.kind === 'veh' && dm > .8) { const r = Math.random(); if (r < .22) comp(S, e, 'imm'); else if (r < .34) comp(S, e, 'opt'); else if (r < .42) comp(S, e, 'gun'); }   // colpo che passa: qualcosa si rompe
    } else if (e.d.kind !== 'air') {
      e.sup = Math.min(100, e.sup + w.sup * (e.d.armor > 0 ? .08 : .35) * (e.inb ? .6 : 1) * (s.cov ? 1.6 : 1) * S.supMul[e.side]); e.lastHit = S.t;
      if (!w.gren && (w.kind !== 'mg' || Math.random() < .5)) S.fx.push({ k: 'miss', x: s.x1, y: s.y1, t: 0, dur: .3, wk: w.kind, x0: s.x0, y0: s.y0, e, cal: w.dmg });   // il colpo mancato finisce da qualche parte: terra, muro, albero
    }
  }

  function indirect(S, u, dt) {
    const f = u.fire, w = u.d.w[0];
    if (u.gunk) { u.fire = null; return; }
    if (u.mv) { f.aim = w.aim; return; }
    if (f.aim > 0) { f.aim -= dt; return; }
    if (u.wcd[0] > 0) return;
    if (u.ammo[0] <= 0 || f.n <= 0) { u.fire = null; return; }
    u.ammo[0]--; f.n--; u.lastFire = S.t; u.lastW = w.kind; u.wcd[0] = f.n > 0 ? (w.burst || w.cd) : w.cd;
    // Tiro osservato: se un amico vede il punto d'arrivo, i colpi successivi si stringono sul bersaglio.
    f.obs = false;
    for (const o of S.units) if (o.alive && o.side === u.side && !o.d.jet && Math.hypot(o.x - f.x, o.y - f.y) < o.d.vis * G.floorVis(o) && G.los(S, o.x, o.y, f.x, f.y, eyeH(o), 1)) { f.obs = true; break; }
    const big = w.kind === 'bm' || w.kind === 'cm' || w.kind === 'hgv';
    const adj = w.salvo ? 1 : f.obs ? Math.max(.4, 1.25 - .3 * f.k) : 1.35, rk = w.kind === 'rocket', sk = big ? w.kind : rk ? 'rocket' : 'shell'; f.k++;
    const dd = Math.hypot(f.x - u.x, f.y - u.y), r = w.disp * (big ? 1 : (.35 + .75 * dd / w.r) * adj) * Math.sqrt(Math.random()), a = Math.random() * 6.283;
    u.aim = Math.atan2(f.y - u.y, f.x - u.x);
    const sh = { k: sk, w, src: u, side: u.side, x0: u.x, y0: u.y, x1: f.x + Math.cos(a) * r, y1: f.y + Math.sin(a) * r, t: 0, dur: G.flightTime(w, dd), smoke: f.smoke, inc: f.inc, mine: f.mine };
    // Testate multiple: si separano in quota e cadono su sei punti sparsi in un'area larga quasi un chilometro.
    if (w.mirv > 1 && !f.mine) { sh.cl = [{ x: sh.x1, y: sh.y1 }]; for (let i = 1; i < w.mirv; i++) { const b = i / (w.mirv - 1) * 6.283 + Math.random(), q = 180 + Math.random() * 260; sh.cl.push({ x: clamp(sh.x1 + Math.cos(b) * q, 5, W - 5), y: clamp(sh.y1 + Math.sin(b) * q, 5, H - 5) }); } }
    S.shots.push(sh);
    S.ev.push({ k: 'shot', w: sk, x: u.x, y: u.y, u, s: sh });
    // Chi tira si tradisce: il nemico ne stima a grandi linee la posizione (vampe, suono). Con un radar controbatteria la conosce al metro.
    if (!u.spotted) u.ghost = { x: u.x + (Math.random() - .5) * 440, y: u.y + (Math.random() - .5) * 440, t: S.t, arty: true };
    if (f.n <= 0) u.fire = null;
  }

  function fire(S, u, dt) {
    const d = u.d; if (d.jet) return;
    for (let i = 0; i < d.w.length; i++) if (u.wcd[i] > 0) u.wcd[i] -= dt;
    if (u.rout > 0) return;
    if (u.fire) { indirect(S, u, dt); return; }
    if (u.hold || u.man || u.ride || u.cq) return;
    const rb = G.floorRange(u);
    for (let i = 0; i < d.w.length; i++) {
      const w = d.w[i], e = u.wt[i]; if (!e || w.ind || u.wcd[i] > 0) continue;
      if (!e.alive || !e.spotted) { u.wt[i] = null; continue; }
      if (w.still && u.still < .8) continue;
      const air = e.d.kind === 'air', rng = (air ? (w.aaR || w.r) : w.r) * rb, dd = Math.hypot(e.x - u.x, e.y - u.y);
      if (dd > rng + 15) { u.wt[i] = null; continue; }
      // Una squadra ridotta tira più di rado; e chi sta soccorrendo un ferito non spara.
      u.wcd[i] = w.cd * (.85 + .3 * Math.random()) / (d.kind === 'inf' ? (.4 + .6 * u.hp / d.hp) * Math.max(.34, 1 - u.busy / Math.max(1, Math.ceil(u.hp))) : 1);
      if (w.ammo) u.ammo[i]--;
      u.lastFire = S.t; u.lastW = w.kind; u.aim = Math.atan2(e.y - u.y, e.x - u.x);
      const gm = w.kind === 'msl' || w.kind === 'sam';
      let p = w.acc * ST_ACC[u.st] * S.accMul[u.side] * (u.optk ? .7 : 1) * (u.mv ? (gm ? .5 : .65) : 1) * (gm ? 1.1 - .25 * dd / rng : 1.25 - .85 * Math.pow(dd / rng, 1.4));
      if (air) p *= e.d.jet ? .5 : .85;
      else { if (G.inCover(S.map, e)) p *= e.d.kind === 'inf' ? .5 : .75; if (e.mv && e.d.kind !== 'inf') p *= .85; if (e.inb) p *= .8; if (e.tr) p *= e.tr.lvl > 1 ? .5 : .75; }
      const f = u.flk && u.flk.e === e ? u.flk : null, fl = f && f.ph === 'in' && i === 0;
      if (fl) p = w.acc * ST_ACC[u.st] * S.accMul[u.side] * (1.25 - .85 * Math.pow(dd / rng, 1.4)) * 1.15;   // dal fianco il riparo non serve
      const hit = Math.random() < p, sc = w.gren ? 14 : 50, mx = hit ? 0 : (Math.random() - .5) * sc, my = hit ? 0 : (Math.random() - .5) * sc;
      const ox = fl && Math.random() < .55 ? f.x : u.x, oy = fl && ox === f.x ? f.y : u.y;
      S.shots.push({ k: w.kind, w, src: u, tgt: e, side: u.side, x0: ox, y0: oy, x1: e.x + mx, y1: e.y + my, t: 0, dur: Math.max(.05, (w.gren ? 1.4 : 0) + dd / w.spd), hit, air, guide: !!w.guide, flank: fl, cov: !!(f && f.ph === 'go') });
      if (w.kind === 'msl' && !air && e.d.kind === 'veh' && e.d.armor > 0 && S.t - (e.smkT || -99) > 45 && Math.random() < .7) e.smkReq = S.t + .8 + Math.random();
      S.ev.push({ k: 'shot', w: w.kind, x: u.x, y: u.y, u });
    }
  }

  function move(S, u, dt) {
    const d = u.d, M = S.map;
    if (d.jet) {
      const j = u.jet; u.x += j.dir * d.speed * dt; u.face = j.dir > 0 ? 0 : Math.PI;
      // Le bombe cadono per il tempo che la quota impone (qualche secondo) e intanto avanzano con l'aereo; i razzi partono a 1500 m.
      const fall = Math.sqrt(2 * 300 / 9.81);
      if (!j.drop && (j.tx - u.x) * j.dir < (j.mode === 'rocket' ? 1500 : d.speed * fall)) {
        j.drop = true;
        if (j.mode === 'rocket') for (let i = 0; i < 14; i++) S.shots.push({ k: 'rocket', w: G.ROCKETS, src: u, side: u.side, x0: u.x + j.dir * d.speed * i * .085, y0: u.y,
          x1: j.tx + j.dir * (i * 22 - 150) + (Math.random() - .5) * 24, y1: j.ty + (Math.random() - .5) * 40, t: -i * .085, dur: 1500 / (G.ROCKETS.spd + d.speed) + Math.random() * .2, h0: G.jetAlt(u) });
        else if (j.mode === 'nap') for (let i = 0; i < 4; i++) S.shots.push({ k: 'bomb', w: G.NAP, src: u, side: u.side, x0: u.x, y0: u.y, nap: true,
          x1: j.tx + j.dir * (i * 50 - 75) + (Math.random() - .5) * 14, y1: j.ty + (Math.random() - .5) * 18, t: 0, dur: fall + i * .17, h0: G.jetAlt(u) });
        else if (j.mode === 'bb') for (let i = 0; i < 2; i++) S.shots.push({ k: 'bomb', w: G.BB, src: u, side: u.side, x0: u.x, y0: u.y,
          x1: j.tx + j.dir * (i * 14 - 7) + (Math.random() - .5) * 8, y1: j.ty + (Math.random() - .5) * 8, t: 0, dur: fall + i * .1, h0: G.jetAlt(u) });
        else for (let i = 0; i < 4; i++) S.shots.push({ k: 'bomb', w: G.BOMB, src: u, side: u.side, x0: u.x, y0: u.y,
          x1: j.tx + j.dir * (i * 48 - 72) + (Math.random() - .5) * 30, y1: j.ty + (Math.random() - .5) * 40, t: 0, dur: fall + i * .13, h0: G.jetAlt(u) });
        S.ev.push({ k: 'release', x: u.x, y: u.y, mode: j.mode });
      }
      if (u.x < -400 || u.x > W + 400) { u.alive = false; u.gone = true; }
      return;
    }
    // Fumogeni: il carro che vede partire un missile verso di sé (o che incassa un colpo) si copre col fumo.
    if (u.smkReq && S.t >= u.smkReq) { u.smkReq = 0; u.smkT = S.t; S.smokes.push({ x: u.x + Math.cos(u.aim) * 14, y: u.y + Math.sin(u.aim) * 14, r: 36, t: 0, dur: 24, small: true }); S.ev.push({ k: 'smokepop', u }); u.covT = -99; }
    if (d.kind === 'air' && d.fuel && !u.dry) { u.fuel -= dt; if (u.fuel <= 0) { u.fuel = 0; u.dry = true; S.ev.push({ k: 'nofuel', u }); } }
    if (d.kind !== 'air' && S.map.brAx) onBridge(S.map, u, dt);
    if (u.drv) { drive(S, u, dt); return; }
    if (u.imm || u.dry) { if (u.path) { u.path = null; u.ord = null; } u.job = null; u.mv = false; u.still += dt; if (!u.man && S.t - u.lastFire > 1.5) u.aim = turn(u.aim, u.face, 3 * dt); return; }   // cingolo rotto o serbatoio vuoto: fermo
    if (u.job && jobStep(S, u, dt)) return;
    const o = u.ord;
    if (o && o.tgt) {
      const t = o.tgt;
      if (!t.alive) { u.ord = null; u.path = null; }
      else if ((o.rp -= dt) <= 0) {
        o.rp = Math.hypot(t.x - u.x, t.y - u.y) > 900 ? 7 : 2.5;
        if (t.spotted && Math.hypot(t.x - o.x, t.y - o.y) > 50) { o.x = t.x; o.y = t.y; u.path = G.findPath(M, u.x, u.y, t.x, t.y, G.pk(u), false); u.pi = 0; }
      }
    }
    const halt = (u.ord && u.ord.k === 'attack' && u.engaged && (!u.ord.tgt || u.wt.indexOf(u.ord.tgt) >= 0)) || u.cq;
    let mv = false;
    if (u.path && !halt) {
      let p = u.path[u.pi], dx = p.x - u.x, dy = p.y - u.y, dd = Math.hypot(dx, dy);
      // Una tappa intermedia a portata di mano, o già superata perché i vicini hanno spinto oltre, si dà per fatta:
      // altrimenti chi deve tornare indietro di pochi passi si incastra contro chi arriva.
      const vehP = (d.kind === 'veh' || !!u.mnt) && d.kind !== 'air', look = vehP ? Math.max(9, .55 * (u.vv || 0)) : 9;   // un mezzo guarda più avanti quanto più corre
      while (u.pi < u.path.length - 1) {
        const q = u.path[u.pi + 1]; if (dd > look && !(dd < 34 && dx * (q.x - p.x) + dy * (q.y - p.y) < 0)) break;
        u.pi++; p = q; dx = p.x - u.x; dy = p.y - u.y; dd = Math.hypot(dx, dy);
      }
      const tc = d.kind === 'air' ? 0 : G.terrAt(M, u.x, u.y);
      u.ride = !!u.mnt;
      // Macerie sulla strada: il mezzo (non il genio) si ferma e cerca un altro passaggio.
      if ((d.kind === 'veh' || u.ride) && !d.clr && S.t - (u.rpT || -9) > 3) {
        const ax = u.x + dx / (dd || 1) * 14, ay = u.y + dy / (dd || 1) * 14;
        if (ax > 0 && ay > 0 && ax < W && ay < H && M.terr[M.idx(ax, ay)] === 7) { u.rpT = S.t; const e = u.path[u.path.length - 1]; u.path = G.findPath(M, u.x, u.y, e.x, e.y, G.pk(u), false); u.pi = 0; S.ev.push({ k: 'blocked', u }); return; }
      }
      // Su strada i mezzi tengono la loro velocità di strada, sullo sterrato un po' meno, nei campi molto meno (G.topSpeed).
      let onRoad = tc === 4 || tc === 5, rdirt = onRoad && M.dirt && M.dirt[M.idx(u.x, u.y)];
      if (!onRoad && vehP && (tc === 0 || tc === 1 || tc === 2)) { const r = G.roadUnder(M, u.x, u.y); if (r) { onRoad = true; rdirt = r.dirt; } }
      const sp = G.topSpeed(u, onRoad && tc !== 5 ? 4 : tc, rdirt) * (u.rout > 0 ? 1.15 : ST_SPD[u.st]);
      // Le salite ripide rallentano i mezzi: oltre il 10% di pendenza la velocità cala, fino a meno della metà.
      let sk = 1; if (d.kind === 'veh' || u.ride) { const sl = (M.hc[M.idx(clamp(u.x + dx / (dd || 1) * 12, 1, W - 1), clamp(u.y + dy / (dd || 1) * 12, 1, H - 1))] - M.hc[M.idx(u.x, u.y)]) / 12; if (sl > .1) sk = Math.max(.4, 1 - (sl - .1) * 2.4); }
      // Un mezzo non parte e non si ferma di colpo, rallenta prima delle curve in proporzione a quanto sono strette, gira il muso verso
      // la strada prima di prendere velocità e tiene la distanza da chi lo precede invece di spingerlo.
      let step = sp * dt * sk, err = 0, starting = false; const trk = !!G.TRACKED[u.type] && !u.mnt, lastP = u.path[u.path.length - 1], toEnd = Math.hypot(lastP.x - u.x, lastP.y - u.y);
      if (vehP) {
        let kap = 0; { const far = Math.max(32, (u.vv || 0) * (u.vv || 0) / 11 + 10); let ax = dx / (dd || 1), ay = dy / (dd || 1), px = p.x, py = p.y, acc = dd, pda = 0, pel = Math.max(dd, 5); for (let i = u.pi + 1; i < u.path.length && acc < far; i++) { const q = u.path[i], ex = q.x - px, ey = q.y - py, el = Math.hypot(ex, ey); if (el < .5) continue; const bx = ex / el, by = ey / el, da = Math.acos(clamp(ax * bx + ay * by, -1, 1)), k2 = (da + pda) / (el + pel); if (k2 > kap) kap = k2; pda = da; pel = el; ax = bx; ay = by; px = q.x; py = q.y; acc += el; } }   // la curva più stretta che viene: gradi per metro
        { const df = Math.atan2(dy, dx) - u.face; err = Math.abs(Math.atan2(Math.sin(df), Math.cos(df))); }
        let vt = sp * sk; if (kap > .004) vt = Math.min(vt, Math.max(2.8, Math.sqrt((trk ? 2.6 : 3.4) / kap)));
        if (err > .45) vt *= clamp(1.35 - err * (trk ? 1 : .8), trk ? .04 : .18, 1);
        if (toEnd < 60) vt = Math.min(vt, .7 + Math.sqrt(4.4 * toEnd));
        const fx = Math.cos(u.face), fy = Math.sin(u.face);
        for (const o of S.units) { if (o === u || !o.alive || !o.mv || o.inb || (o.d.kind !== 'veh' && !o.ride)) continue; const ox = o.x - u.x, oy = o.y - u.y; if (ox > 46 || ox < -46 || oy > 46 || oy < -46) continue; const g = Math.hypot(ox, oy); if (g > 46 || g < .1 || (ox * fx + oy * fy) / g < .8 || Math.cos(o.face - u.face) < .3) continue; vt = Math.min(vt, Math.max(0, (o.vv || 0) + (g - 21) * .45)); }
        const v0 = u.vv || 0; u.vv = v0 + clamp(vt - v0, -5.5 * dt, (trk ? 1.7 : 2.4) * dt); step = u.vv * dt; starting = err > .45 || (u.vv < 1.2 && vt > 1.5);
      }
      // Meta occupata da un'altra pedina o passaggio intasato: se manca poco e da più di un secondo non ci si avvicina,
      // la tappa si dà per fatta. Altrimenti chi arriva secondo spinge all'infinito e non risulta mai fermo.
      if (u.bp !== u.path || u.bi !== u.pi) { u.bp = u.path; u.bi = u.pi; u.bd = dd; u.bt = 0; }
      else if (dd < u.bd - .4) { u.bd = dd; u.bt = 0; } else if (!starting) u.bt += dt;
      if (u.bt > 4 && (dd >= 42 || (vehP && toEnd >= 42)) && d.kind !== 'air') { const e = u.path[u.path.length - 1]; u.path = G.findPath(M, u.x, u.y, e.x, e.y, G.pk(u), false); u.pi = 0; u.bt = 0; return; }   // fermo da quattro secondi lontano dalla tappa: si rifà la strada da qui
      const jam = u.bt > 1.2 && dd < 42 && (!vehP || toEnd < 42);
      if (jam && vehP) u.pi = u.path.length - 1;   // col percorso a passi fitti, «tappa fatta» vuol dire arrivati: non si mangia la strada un passo alla volta restando fermi
      if (dd <= step || jam) {
        if (!jam) { u.x = p.x; u.y = p.y; }
        if (++u.pi >= u.path.length) {
          u.path = null;
          if (u.ord && u.ord.k === 'enter') { const b = u.ord.b; if (!b.dead && !b.occ) { u.inb = b; b.occ = u; u.x = b.x; u.y = b.y; S.ev.push({ k: 'enter', u, b }); if (b.bunker) b.side = u.side; } u.ord = null; }
          else if (u.ord && u.ord.k === 'trench') { const t = u.ord.t; if (!t.occ) { u.tr = t; t.occ = u; u.x = t.x; u.y = t.y; u.face = t.a; S.ev.push({ k: 'trench', u, t, lvl: t.lvl, occ: 1 }); } u.ord = null; }
          else if (u.ord && u.ord.k === 'assault') {
            const b = u.ord.b; u.ord = null;
            if (!b.dead && b.occ && b.occ.alive && b.occ.side !== u.side) joinCq(S, b, u);
            else if (!b.dead && !b.occ) { u.inb = b; b.occ = u; u.x = b.x; u.y = b.y; S.ev.push({ k: 'enter', u, b }); }
          }
          else if (d.kind === 'inf' && !u.ride && u.rout <= 0) {
            // Chi si ferma accanto a una trincea vuota ci si cala dentro.
            const t = freeTrench(S, u.x, u.y, 16); if (t) { u.tr = t; t.occ = u; u.x = t.x; u.y = t.y; u.face = t.a; S.ev.push({ k: 'trench', u, t, lvl: t.lvl, occ: 1 }); }
            // fermati lontano dalla meta con del filo spinato in mezzo: lo si taglia e si riparte
            if (u.ord && !u.ord.tgt && S.obs.size && Math.hypot(u.ord.x - u.x, u.ord.y - u.y) > 30) u.want = { x: u.ord.x, y: u.ord.y, k: u.ord.k === 'fast' ? 'move' : u.ord.k, t: S.t };
            if (u.ord && (!u.ord.tgt || !u.ord.tgt.spotted)) u.ord = null;
          }
          else if (u.ord && (!u.ord.tgt || !u.ord.tgt.spotted)) u.ord = null;
        }
      } else {
        // Tagliando una curva non si finisce in acqua: se il passo porta in una cella d'acqua si scivola lungo la riva, un asse per volta.
        let mx = dx / dd, my = dy / dd;
        if (vehP && u.pi < u.path.length - 1 && err < .7) { const fx = Math.cos(u.face), fy = Math.sin(u.face); if (pass(M, u, u.x + fx * (step + 3), u.y + fy * (step + 3))) { mx = fx; my = fy; } }   // il mezzo va dove punta il muso, e il muso gira verso la strada: niente scivolate di lato
        let nx = u.x + mx * step, ny = u.y + my * step;
        if (d.kind !== 'air' && tc !== 3 && M.terr[M.idx(nx, ny)] === 3) { if (M.terr[M.idx(nx, u.y)] !== 3 && Math.abs(dx) > .5) { ny = u.y; nx = u.x + Math.sign(dx) * step; } else if (M.terr[M.idx(u.x, ny)] !== 3 && Math.abs(dy) > .5) { nx = u.x; ny = u.y + Math.sign(dy) * step; }
          else { // chiuso in un angolo della riva: si punta al centro della cella asciutta vicina che avvicina di più alla tappa
            const cx = (u.x / C) | 0, cy = (u.y / C) | 0, pc = G.PCOST[G.pk(u)]; let bx = -1, by = -1, bd = 1e9;
            for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const X = cx + a, Y = cy + b; if ((!a && !b) || X < 0 || Y < 0 || X >= M.gw || Y >= M.gh || !pc[M.terr[Y * M.gw + X]]) continue; const q = Math.hypot((X + .5) * C - p.x, (Y + .5) * C - p.y); if (q < bd) { bd = q; bx = (X + .5) * C; by = (Y + .5) * C; } }
            if (bx >= 0) { const l = Math.hypot(bx - u.x, by - u.y) || 1; nx = u.x + (bx - u.x) / l * step; ny = u.y + (by - u.y) / l * step; if (M.terr[M.idx(nx, ny)] === 3) { nx = u.x; ny = u.y; } } } }
        u.x = nx; u.y = ny;
        u.face = turn(u.face, Math.atan2(dy, dx), (vehP ? Math.min(3.2, 5.5 / Math.max(u.vv || 0, 1.5)) : d.kind === 'veh' ? 3.5 : 8) * dt);   // più si corre, più larga la curva: mezzo g di lato al massimo
      }
      mv = true;
      if (d.kind === 'veh' && d.fuel) { u.fuel -= step * (onRoad ? 1 : 1.4); if (u.fuel <= 0) { u.fuel = 0; u.dry = true; u.path = null; u.ord = null; S.ev.push({ k: 'nofuel', u }); } }
      if (d.kind !== 'air') { const ck = M.idx(u.x, u.y); if (ck !== u.ck) { u.ck = ck; cellEnter(S, u, ck); if (!u.alive) return; } }
    } else { u.ride = !!u.mnt; u.vv = 0; if (u.engaged && d.kind === 'veh') u.face = turn(u.face, u.aim, 1.5 * dt); }
    if (!u.man && S.t - u.lastFire > 1.5) u.aim = turn(u.aim, u.face, 3 * dt);
    u.mv = mv; u.still = mv ? 0 : u.still + dt;
    // La seconda squadra che aggira il nemico: avanza di nascosto verso il fianco mentre la prima lo tiene inchiodato.
    if (u.flk) { const f = u.flk, tx = f.ph === 'back' ? u.x : f.tx, ty = f.ph === 'back' ? u.y : f.ty, dd = Math.hypot(tx - f.x, ty - f.y), st = (f.ph === 'back' ? 2.4 : 1.7) * dt;
      if (dd > st) { f.x += (tx - f.x) / dd * st; f.y += (ty - f.y) / dd * st; f.mv = true; } else { f.x = tx; f.y = ty; f.mv = false; if (f.ph === 'go') { f.ph = 'in'; S.ev.push({ k: 'flankin', u, e: f.e }); } } }
  }
  // Ostacolo vero per chi guida: le case con la loro pianta esatta (non il quadretto di dieci metri), l'acqua, le macerie, i denti di drago.
  function solid(S, u, x, y) {
    const M = S.map, kind = G.pk(u); if (x < 10 || y < 10 || x > W - 10 || y > H - 10) return true; if (kind === 'air') return false;
    const pc = G.PCOST[kind], pad = kind === 'inf' ? .8 : 2;
    for (const [a, b] of [[0, 0], [pad, 0], [-pad, 0], [0, pad], [0, -pad]]) { const k = M.idx(x + a, y + b), t = M.terr[k]; if (t !== 6) continue; const B = M.bAt && M.bAt[k] >= 0 ? S.blds[M.bAt[k]] : null; if (!B) { if (!a && !b) return true; continue; } if (!B.dead && Math.abs(x - B.x) < B.w / 2 + pad && Math.abs(y - B.y) < B.h / 2 + pad) return true; }
    const t = M.terr[M.idx(x, y)]; return t !== 6 && !pc[t];
  }
  // Pedina guidata dal giocatore in terza persona. u.drv: { thr, str } volante e acceleratore, oppure { x, y } la direzione voluta sul terreno;
  // aim = dove guarda la torretta. Accelera, frena, sterza da ferma solo se cingolata; contro un muro si ferma o ci striscia lungo.
  function drive(S, u, dt) {
    const M = S.map, d = u.d, D = u.drv, veh = d.kind === 'veh' || !!u.mnt, trk = !!G.TRACKED[u.type] && !u.mnt; u.ride = !!u.mnt; u.path = null; u.ord = null; u.job = null; u.ret = null; u.retReq = null; u.dig = null; u.manT = S.t;
    const tc = d.kind === 'air' ? 0 : G.terrAt(M, u.x, u.y), k0 = M.idx(u.x, u.y); let vm = u.imm || u.dry ? 0 : G.topSpeed(u, tc === 6 ? 2 : tc, M.dirt && M.dirt[k0]); if (d.kind === 'inf' && !u.mnt) vm *= D.run ? 1.9 : 1.15;
    let v = u.vel || 0, want = 0, ang = u.face;
    if (veh && D.thr !== undefined) { want = D.thr >= 0 ? D.thr * vm : D.thr * vm * .35; u.face = turn(u.face, u.face + (D.str || 0) * (v < -.3 && !trk ? -1 : 1), (trk ? .95 : Math.min(1, Math.abs(v) / 4) * .95) * dt * Math.abs(D.str || 0)); ang = u.face; }
    else { const m = Math.min(1, Math.hypot(D.x || 0, D.y || 0)); if (m > .12) { const a = Math.atan2(D.y, D.x);
        if (veh) { const df = Math.atan2(Math.sin(a - u.face), Math.cos(a - u.face)), back = Math.abs(df) > 2.35 && v < 3; want = back ? -m * vm * .35 : m * vm * Math.max(trk ? .1 : .3, Math.cos(df)); u.face = turn(u.face, back ? a + Math.PI : a, (trk ? .95 : Math.min(1, .25 + Math.abs(v) / 5) * .95) * dt); ang = u.face; }
        else { u.face = turn(u.face, a, (d.kind === 'air' ? 1.8 : 9) * dt); want = m * vm; ang = d.kind === 'air' ? u.face : a; } } }
    const acc = veh ? (Math.abs(want) < Math.abs(v) || want * v < 0 ? 9 : 3.4) : 12; v += clamp(want - v, -acc * dt, acc * dt);
    if (veh && v) { const s = Math.sign(v), sl = (M.hc[M.idx(clamp(u.x + Math.cos(ang) * 12 * s, 1, W - 1), clamp(u.y + Math.sin(ang) * 12 * s, 1, H - 1))] - M.hc[k0]) / 12; if (sl > .1) v = s * Math.min(Math.abs(v), vm * Math.max(.4, 1 - (sl - .1) * 2.4)); }
    const nx = u.x + Math.cos(ang) * v * dt, ny = u.y + Math.sin(ang) * v * dt, was = Math.abs(v), x0 = u.x, y0 = u.y;
    if (was > .02) { const stuck = solid(S, u, u.x, u.y);
      if (stuck || !solid(S, u, nx, ny)) { u.x = clamp(nx, 10, W - 10); u.y = clamp(ny, 10, H - 10); } else if (!solid(S, u, nx, u.y)) { u.x = nx; v *= .92; } else if (!solid(S, u, u.x, ny)) { u.y = ny; v *= .92; } else { v = 0; if (was > 3.5) S.ev.push({ k: 'bump', u, v: was }); } }
    u.vel = v; const step = Math.hypot(u.x - x0, u.y - y0), mv = Math.abs(v) > .25, on = tc === 4 || tc === 5;
    if (d.kind === 'veh' && d.fuel && step) { u.fuel -= step * (on ? 1 : 1.4); if (u.fuel <= 0) { u.fuel = 0; u.dry = true; S.ev.push({ k: 'nofuel', u }); } }
    if (d.kind !== 'air' && step) { const ck = M.idx(u.x, u.y); if (ck !== u.ck) { u.ck = ck; cellEnter(S, u, ck); if (!u.alive) return; } }
    if (D.aim !== undefined) u.aim = turn(u.aim, D.aim, (veh ? 1.5 : 9) * dt); else if (S.t - u.lastFire > 1.5) u.aim = turn(u.aim, u.face, 3 * dt);
    u.mv = mv; u.still = mv ? 0 : u.still + dt;
  }
  G.takeWheel = function (S, u, on) { u.man = !!on; u.vel = 0; if (on) { leave(u); u.fire = null; u.path = null; u.ord = null; u.job = null; u.drv = { x: 0, y: 0 }; } else u.drv = null; };
  // Lavori dell'escavatore. Ritorna true se in questo passo ha mosso lui la pedina.
  function jobStep(S, u, dt) {
    const wk = u.job, M = S.map;
    if (wk.k === 'tr') {
      if (wk.ph === 'go') { if (Math.hypot(u.x - wk.pts[0].x, u.y - wk.pts[0].y) < 25) { wk.ph = 'dig'; u.path = null; S.ev.push({ k: 'workstart', wk }); } else { if (!u.path) G.order(S, [u], 'move', wk.pts[0].x, wk.pts[0].y), u.job = wk; return false; } }
      if (u.rout > 0) return false;
      const P = polyAt(wk.pts, wk.dug), c = G.terrAt(M, P.x, P.y), sp = c === 3 || c === 6 || c === 4 || c === 5 ? 14 : c === 1 ? G.DIG_SPD * .45 : c === 7 ? G.DIG_SPD * .5 : G.DIG_SPD;
      wk.dug = Math.min(wk.L, wk.dug + sp * dt);
      const Q = polyAt(wk.pts, wk.dug), off = u.side ? 5 : -5;
      u.x = clamp(Q.x - Math.sin(Q.a) * off, 5, W - 5); u.y = clamp(Q.y + Math.cos(Q.a) * off, 5, H - 5); u.face = Q.a; u.mv = true; u.still = 0;
      while (wk.dug >= wk.next || (wk.dug >= wk.L && wk.next - 20 < wk.L - 6)) {
        const s0 = wk.next - 20, s1 = Math.min(wk.next, wk.L), m = polyAt(wk.pts, (s0 + s1) / 2), cm = G.terrAt(M, m.x, m.y);
        if (cm !== 3 && cm !== 6) { const fa = m.a + (Math.cos(m.a + Math.PI / 2) * (u.side ? -1 : 1) > 0 ? Math.PI / 2 : -Math.PI / 2);
          const p0 = polyAt(wk.pts, s0), p1 = polyAt(wk.pts, s1);
          const t = { id: S.nextId++, x: m.x, y: m.y, a: fa, lvl: 3, occ: null, side: u.side, len: s1 - s0, wk: wk.id, p0: { x: p0.x, y: p0.y }, p1: { x: p1.x, y: p1.y }, ends: [s0 < .01, s1 > wk.L - .01] }; S.trenches.push(t); S.ev.push({ k: 'trench', t, lvl: 3, eng: 1 }); }
        wk.next += 20; if (s1 >= wk.L) break;
      }
      if (wk.dug >= wk.L) { u.job = null; wk.done = true; S.ev.push({ k: 'workdone', wk, u }); }
      return true;
    }
    if (wk.k === 'ob' || wk.k === 'mn') {
      if (wk.ph === 'go') { if (Math.hypot(u.x - wk.pts[0].x, u.y - wk.pts[0].y) < 25) { wk.ph = 'dig'; u.path = null; S.ev.push({ k: 'workstart', wk }); } else { if (!u.path) { G.order(S, [u], 'move', wk.pts[0].x, wk.pts[0].y); u.job = wk; } return false; } }
      if (u.rout > 0) return false;
      if ((wk.k === 'mn' ? u.mst : u.lay) <= 0) { u.job = null; wk.done = true; S.ev.push({ k: 'workdone', wk, u, short: true }); return true; }
      wk.dug = Math.min(wk.L, wk.dug + (wk.kind === 'teeth' ? 2.6 : 4.5) * dt);
      const Q = polyAt(wk.pts, wk.dug), nx = -Math.sin(Q.a), ny = Math.cos(Q.a), sg = wk.k === 'mn' ? 0 : (nx * (u.side ? 1 : -1) >= 0 ? 1 : -1) * 13;   // il mezzo resta dal proprio lato dell'ostacolo
      u.x = clamp(Q.x + nx * sg, 5, W - 5); u.y = clamp(Q.y + ny * sg, 5, H - 5); u.face = Q.a; u.mv = true; u.still = 0;
      while (wk.next <= wk.dug) { const P = polyAt(wk.pts, wk.next);
        if (wk.k === 'mn') { for (const o of [-10, 0, 10]) { if (u.mst <= 0) break; if (addMine(S, M.idx(clamp(P.x - Math.sin(P.a) * o, 1, W - 1), clamp(P.y + Math.cos(P.a) * o, 1, H - 1)), u.side, 'at')) { u.mst--; wk.n++; } } }
        else if (u.lay > 0 && setObs(S, M.idx(P.x, P.y), wk.kind, u.side)) { u.lay--; wk.n++; }
        wk.next += 5; }
      if (wk.dug >= wk.L) { u.job = null; wk.done = true; S.ev.push({ k: 'workdone', wk, u }); }
      return true;
    }
    if (wk.k === 'fix') {
      const t = wk.t; if (!(t.col > 0) || S.trenches.indexOf(t) < 0) { u.job = null; wk.done = true; return false; }
      if (Math.hypot(u.x - t.x, u.y - t.y) > 30) { if (!u.path) { G.order(S, [u], 'move', clamp(t.x + (u.side ? 14 : -14), 5, W - 5), t.y); u.job = wk; } return false; }
      if (u.path) u.path = null; if (u.rout > 0) return false;
      u.mv = false; u.still += dt; t.col = Math.max(0, t.col - dt / 8);
      if (t.col <= 0) { fixTrench(S, t); u.job = null; wk.done = true; const nx = S.trenches.find(q => q.col > 0 && Math.hypot(q.x - u.x, q.y - u.y) < 160);
        if (nx) { const w2 = { id: S.nextId++, k: 'fix', side: u.side, t: nx }; S.works.push(w2); u.job = w2; } else S.ev.push({ k: 'workdone', wk, u }); }
      return true;
    }
    if (wk.k === 'br') { // il ponte militare: da fermo sulla riva, gli elementi in acqua uno dopo l'altro
      if (Math.hypot(u.x - wk.x, u.y - wk.y) > 24) { if (!u.path) { G.order(S, [u], 'move', wk.x, wk.y); u.job = wk; } return false; }
      if (u.path) u.path = null; if (u.rout > 0) return false;
      u.mv = false; u.still += dt; if (!wk.on) { wk.on = true; S.ev.push({ k: 'mbstart', wk, u }); }
      wk.prog += dt;
      if (wk.prog >= wk.need) { u.pont = Math.max(0, u.pont - wk.L); u.job = null; wk.done = true;
        const b = G.addBridge(S, wk.ax - wk.dx * 4, wk.ay - wk.dy * 4, wk.bx + wk.dx * 4, wk.by + wk.dy * 4, { side: u.side, n: wk.n }); wk.b = b; /* quattro metri sulla riva per parte, come lo si vede */
        { const o = wk.over, sg = o ? (o.dx * wk.dx + o.dy * wk.dy >= 0 ? 1 : -1) : 0, tx = o ? o.x + o.dx * sg * (o.L / 2 + 55) : wk.ax - wk.dx * 34 - wk.dy * 30, ty = o ? o.y + o.dy * sg * (o.L / 2 + 55) : wk.ay - wk.dy * 34 + wk.dx * 30; // finito il lavoro libera il passaggio: oltre il ponte se era fermo sull'impalcato, di lato se era sulla riva
          const kk = G.pk(u), c2 = M.center(M.near(clamp(tx, 20, W - 20), clamp(ty, 20, H - 20), kk)); G.order(S, [u], 'move', c2.x, c2.y); } S.ev.push({ k: 'mbridge', wk, u, b }); S.ev.push({ k: 'workdone', wk, u }); }
      return true;
    }
    if (wk.k === 'bk') {
      if (Math.hypot(u.x - wk.x, u.y - wk.y) > 20) { if (!u.path) { G.order(S, [u], 'move', wk.x, wk.y); u.job = wk; } return false; }
      if (u.path) { u.path = null; }
      if (u.rout > 0) return false;
      u.mv = false; u.still += dt; wk.prog += dt;
      if (wk.prog >= wk.need) {
        const k = M.idx(wk.x, wk.y), c = M.center(k);
        if (M.terr[k] !== 3 && M.terr[k] !== 6) {
          const a = u.side ? Math.PI : 0, b = { i: S.blds.length, x: c.x, y: c.y, w: 9, h: 7, a, fl: 1, cells: [k], ref: null, ht: 2.4, bunker: true, side: u.side, hp: 50, max: 50, occ: null, dead: false, st: 0, fl0: 1, stock: 0, cap: 600, tw: false };
          S.blds.push(b); M.terr[k] = 6; M.oh[k] = 3; S.lv = (S.lv || 0) + 1; S.compDirty = true; S.ev.push({ k: 'bunker', b });
        }
        u.job = null; wk.done = true; S.ev.push({ k: 'workdone', wk, u });
      }
      return true;
    }
    return false;
  }

  // La minaccia più vicina che si vede (per sapere da che parte nascondersi).
  function threatOf(S, u, R = 1500) {
    let best = null, bd = R;
    for (const e of S.units) { if (!e.alive || e.side === u.side || !e.spotted || e.d.kind === 'air' || !e.d.w.length || e.d.w[0].ind) continue; const dx = e.x - u.x; if (dx > bd || dx < -bd) continue; const d = Math.hypot(dx, e.y - u.y); if (d < bd) { bd = d; best = e; } }
    return best;
  }
  G.threatOf = threatOf;
  function hideSpot(S, u) {
    const M = S.map, th = threatOf(S, u, 2000), ax = th ? u.x - th.x : (u.side ? 1 : -1), ay = th ? u.y - th.y : 0, al = Math.hypot(ax, ay) || 1, ux = ax / al, uy = ay / al, inf = u.d.kind === 'inf';
    const away = (x, y) => ((x - u.x) * ux + (y - u.y) * uy) / (Math.hypot(x - u.x, y - u.y) || 1);
    if (inf) {
      let bb = null, bd = 380; for (const b of S.blds) { if (b.dead || b.occ || (b.bunker && b.side !== u.side)) continue; const d = Math.hypot(b.x - u.x, b.y - u.y); if (d < bd && away(b.x, b.y) > -.2) { bd = d; bb = b; } }
      if (bb) return { b: bb };
      let bt = null; bd = 260; for (const t of S.trenches) { if (t.occ || t.blk) continue; const d = Math.hypot(t.x - u.x, t.y - u.y); if (d < bd && away(t.x, t.y) > -.2) { bd = d; bt = t; } }
      if (bt) return { t: bt };
    }
    let best = null, bs = -1e9;
    for (let r = 60; r <= 320; r += 65) for (let k = 0; k < 14; k++) {
      const a = Math.atan2(uy, ux) + (k / 13 - .5) * 2.6, x = clamp(u.x + Math.cos(a) * r, 15, W - 15), y = clamp(u.y + Math.sin(a) * r, 15, H - 15), c = G.terrAt(M, x, y);
      if (c === 3 || c === 6 || (!inf && (c === 7 || c === 1))) continue;
      let sc = (c === 1 || c === 2 || c === 7 ? 50 : 0) - r * .12 + away(x, y) * 30;
      if (th && !G.los(S, th.x, th.y, x, y, eyeH(th), inf ? 1.2 : 2.4)) sc += 70;
      if (sc > bs) { bs = sc; best = { x, y, cov: sc > 40 }; }
    }
    return best || { x: clamp(u.x + ux * 280, 20, W - 20), y: clamp(u.y + uy * 280, 20, H - 20) };
  }
  G.hideSpot = hideSpot;

  function morale(S, u, dt) {
    if (u.d.kind === 'air') { u.sup = 0; u.st = 0; return; }
    if (S.t - u.lastHit > 2.5) u.sup = Math.max(0, u.sup - dt * (u.led ? 11 : 6));
    if (u.rout > 0) {
      u.rout -= dt; u.st = 3;
      if (u.rout <= 0) { u.sup = Math.min(u.sup, 50); if (!(u.ord && (u.ord.k === 'enter' || u.ord.k === 'trench'))) { u.path = null; u.ord = null; } }
      return;
    }
    // Panico: chi è già malconcio cede prima. Si scappa verso un nascondiglio: un edificio libero, una trincea, un bosco, un paese,
    // dietro qualcosa che copra dal nemico; solo se non c'è niente si arretra allo scoperto.
    const thr = u.d.kind === 'veh' ? (u.hp < u.d.hp * .45 ? 72 : 90) : u.hp < u.d.hp * .5 ? 72 : 88;
    if (u.sup >= thr && !u.d.depot) {
      u.rout = 8 + Math.random() * 4; u.st = 3; u.ord = null; u.fire = null; u.pi = 0; u.job = null; leave(u); if (u.flk) u.flk.ph = 'back';
      const h = hideSpot(S, u);
      if (h.b) { u.ord = { k: 'enter', b: h.b, x: h.b.x, y: h.b.y, tgt: null }; u.path = G.findPath(S.map, u.x, u.y, h.b.x, h.b.y, 'inf', false); }
      else if (h.t) { u.ord = { k: 'trench', t: h.t, x: h.t.x, y: h.t.y, tgt: null }; u.path = G.findPath(S.map, u.x, u.y, h.t.x, h.t.y, 'inf', false); }
      else u.path = G.findPath(S.map, u.x, u.y, h.x, h.y, G.pk(u), false);
      S.ev.push({ k: 'rout', u, hide: !!(h.b || h.t || h.cov) });
      return;
    }
    u.st = u.sup < 30 ? 0 : u.sup < 60 ? 1 : 2;
  }

  function separate(S) {
    const U = S.units, n = U.length, M = S.map;
    for (let i = 0; i < n; i++) {
      const a = U[i]; if (!a.alive || a.d.kind === 'air' || a.inb || a.cq) continue;
      for (let j = i + 1; j < n; j++) {
        const b = U[j]; if (!b.alive || b.d.kind === 'air' || b.inb || b.cq) continue;
        let dx = b.x - a.x, dy = b.y - a.y; if (dx > 18 || dx < -18 || dy > 18 || dy < -18) continue;
        let d = Math.hypot(dx, dy); if (d >= 18) continue;
        if (d < .01) { dx = Math.random() - .5; dy = Math.random() - .5; d = Math.hypot(dx, dy) || 1; }
        const p = (18 - d) * .25, px = dx / d * p, py = dy / d * p;
        if (!a.tr && pass(M, a, a.x - px, a.y - py)) { a.x = clamp(a.x - px, 10, W - 10); a.y = clamp(a.y - py, 10, H - 10); }
        if (!b.tr && pass(M, b, b.x + px, b.y + py)) { b.x = clamp(b.x + px, 10, W - 10); b.y = clamp(b.y + py, 10, H - 10); }
      }
    }
  }

  // ---------- radar controbatteria e difesa aerea ----------
  // Il radar fermo da qualche secondo vede in volo granate, razzi e missili nemici (quelli da crociera solo quando sono già vicini,
  // perché volano bassi) e dalla traiettoria ricava il punto di partenza: la postazione compare sulla mappa e l'artiglieria può rispondere.
  // La contraerea che intercetta difende un'area: tira solo ai colpi diretti lì dentro, nella fase di discesa (i missili da crociera
  // in qualunque momento, appena li vede), con la probabilità del suo tipo; se un radar
  // controbatteria la avvisa in anticipo, colpisce un po' più spesso. Due intercettori al massimo per ogni colpo.
  const ICPT_W = wp('Intercettore', 'icpt', { spd: 1000 });
  function locate(S, side, x, y, k, o) {
    const L = S.locs[side]; let q = L.find(l => Math.hypot(l.x - x, l.y - y) < 90);
    if (q) { q.nw = S.t - q.t > 30; q.t = S.t; q.k = k; q.x = x; q.y = y; } else { q = { x, y, t: S.t, k, n: 0, id: o ? o.id : 0, nw: true }; L.push(q); if (L.length > 30) L.shift(); }
    return q;
  }
  function airDefense(S, dt) {
    const U = S.units, shots = S.shots, rads = [0, 0];
    for (const u of U) if (u.alive && u.d.radar && u.still >= 6 && u.rout <= 0) rads[u.side]++;
    S.radOn = rads;
    for (const s of shots) {
      if (s.done || !G.ICPT[s.k]) continue;
      const def = 1 - s.side;
      if (!s.loc && rads[def] && s.t > 1.5 && (s.k !== 'cm' || s.dur - s.t < 14)) {
        s.loc = true; s.trk = true; const o = s.src, x = s.x0 + (Math.random() - .5) * 30, y = s.y0 + (Math.random() - .5) * 30;
        if (o && o.alive && !o.spotted) o.ghost = { x, y, t: S.t, arty: true, rad: true };
        const q = locate(S, def, x, y, s.k, o);
        S.ev.push({ k: 'radarloc', side: def, x, y, wk: s.k, s, nw: q.nw, d: Math.hypot(s.x1 - s.x0, s.y1 - s.y0) });
      }
    }
    for (const u of U) {
      const I = u.d.icpt; if (!u.alive || !I || u.rout > 0 || u.mv) continue;
      if (u.icd > 0) { u.icd -= dt; continue; }
      if ((I.iam ? u.iam : u.ammo[I.wi]) <= 0) continue;
      const cue = rads[u.side] > 0;
      let best = null, bs = 0, bp = null;
      for (const s of shots) {
        if (s.done || s.side === u.side || !I[s.k] || (s.eng || 0) >= 2) continue;
        const left = s.dur - s.t; if (left < I.react) continue;
        if (Math.hypot(s.x1 - u.x, s.y1 - u.y) > I.prot) continue;                       // difende la sua area, non tutto il cielo
        const f = s.t / s.dur, px = s.x0 + (s.x1 - s.x0) * f, py = s.y0 + (s.y1 - s.y0) * f, dp = Math.hypot(px - u.x, py - u.y);
        if (dp > I.r) continue;
        if (s.k === 'cm' && !s.trk && dp > Math.min(I.r, 7000)) continue;                  // il missile da crociera spunta dall'orizzonte tardi
        if (s.k === 'hgv' ? f < .45 || f > .8 : s.k === 'bm' ? f < .45 : s.k !== 'cm' && f < .3) continue;   // balistici e granate si colpiscono quando ricadono verso l'area difesa
        const sc = (s.w.blast || 30) * (s.eng ? .4 : 1) * (s.k === 'bm' || s.k === 'hgv' ? 2 : 1);
        if (sc > bs) { bs = sc; best = s; bp = dp; }
      }
      if (!best) continue;
      const s = best; s.eng = (s.eng || 0) + 1;
      if (I.iam) u.iam--; else u.ammo[I.wi]--;
      u.icd = I.cd * (.85 + Math.random() * .3); u.lastFire = S.t; u.lastW = 'msl';
      const ispd = I.iam ? 1100 : u.d.w[I.wi].spd || 1000, tf = clamp(bp / ispd + .5, .7, s.dur - s.t - .3);
      const p = Math.min(.95, I[s.k] * (cue ? 1.12 : 1) * S.accMul[u.side]), fm = Math.min(.98, (s.t + tf) / s.dur);
      S.shots.push({ k: 'icpt', w: ICPT_W, src: u, side: u.side, x0: u.x, y0: u.y, x1: s.x0 + (s.x1 - s.x0) * fm, y1: s.y0 + (s.y1 - s.y0) * fm, t: 0, dur: tf, hit: Math.random() < p, tgtS: s, fm, gun: !!I.iam });
      S.ev.push({ k: 'icptfire', u, s });
    }
  }

  // ---------- rifornimento automatico ----------
  // I camion dei rifornimenti scelgono da soli chi ha più bisogno (munizioni consumate, danni, uomini persi), pesato per il valore
  // della pedina e la distanza; ci vanno accanto e, fermi, ricaricano e riparano. Non si avvicinano a meno di 700 m da nemici visti
  // né a chi è sotto il fuoco; quando le scorte scendono sotto il 15% tornano al punto d'ingresso a ricaricarsi.
  // Gli elicotteri senza missili vanno da soli al camion più vicino. Un ordine dato a mano al camion lo toglie dal giro per 45 s.
  // Quello che un camion, un deposito o un bunker fa a chi gli sta accanto oltre a munizioni e uomini: il pieno, le mine e il
  // materiale del genio, e le riparazioni (cingoli, ottiche, arma: dieci secondi l'una).
  function service(S, u, s) {
    const d = u.d;
    if (d.fuel && u.fuel < d.fuel && s.stock >= 2) { u.fuel = Math.min(d.fuel, u.fuel + d.fuel * .07); s.stock -= 2; u.dry = false; }
    if (d.miner && u.mst < d.miner && s.stock >= 3) { u.mst = Math.min(d.miner, u.mst + 6); s.stock -= 3; }
    if (d.layer && u.lay < d.layer && s.stock >= 2) { u.lay = Math.min(d.layer, u.lay + 6); s.stock -= 2; }
    if (d.pont && u.pont < d.pont && s.stock >= 4) { u.pont = Math.min(d.pont, u.pont + 26); s.stock -= 4; }
    if ((u.imm || u.optk || u.gunk) && s.stock >= 10 && (u.repT = (u.repT || 0) + 1) >= 10) { u.repT = 0; s.stock -= 10; const c = u.imm ? 'imm' : u.gunk ? 'gun' : 'opt'; if (u.imm) u.imm = false; else if (u.gunk) u.gunk = false; else u.optk = false; S.ev.push({ k: 'fixed', u, c }); }
  }
  function needOf(u) {
    let n = 0;
    if (u.d.fuel && u.fuel < u.d.fuel * .5) n += (1 - u.fuel / u.d.fuel) * 1.3;
    if (u.imm) n += 1.5; if (u.gunk) n += .8; if (u.optk) n += .5;
    if (u.d.miner) n += (1 - u.mst / u.d.miner) * .6; if (u.d.layer) n += (1 - u.lay / u.d.layer) * .5; if (u.d.pont) n += (1 - u.pont / u.d.pont) * .7;
    for (let i = 0; i < u.d.w.length; i++) { const w = u.d.w[i]; if (w.ammo && w.sc < 999) n += (1 - u.ammo[i] / w.ammo) * (w.ind || w.kind === 'msl' || w.kind === 'sam' ? 1.4 : 1); }
    if (u.d.icpt && u.d.icpt.iam) n += 1 - u.iam / u.d.icpt.iam;
    return n + (1 - u.hp / u.d.hp) * 1.3;
  }
  G.needOf = needOf;
  function supplyRun(S) {
    const U = S.units;
    for (let side = 0; side < 2; side++) {
      if (!S.autoSup[side]) continue;
      const trucks = U.filter(u => u.alive && u.side === side && u.d.stock && !u.d.depot && u.rout <= 0 && S.t - u.manT > 45);
      if (!trucks.length) for (const u of U) if (u.side === side) u.sjob = null; // senza camion niente giri di rifornimento, ma i sanitari lavorano lo stesso
      const foes = U.filter(e => e.alive && e.side !== side && e.spotted && e.d.kind !== 'air');
      const danger = u => foes.some(e => Math.abs(e.x - u.x) < 700 && Math.hypot(e.x - u.x, e.y - u.y) < 700);
      const cand = U.filter(u => u.alive && u.side === side && !u.d.stock && !u.d.jet && u.d.kind !== 'air' && u.rout <= 0 && !u.cq && S.t - u.lastHit > 8 && needOf(u) > .3 && !danger(u));
      const deps = U.filter(u => u.alive && u.side === side && u.d.depot && u.stock > 200), bunkers = S.blds.filter(b => b.bunker && !b.dead && b.side === side && b.stock < b.cap * .5);
      const taken = new Set();
      for (const t of trucks) {
        let e0 = S.map.entries[side][0]; for (const q of S.map.entries[side].concat(deps)) if (Math.hypot(q.x - t.x, q.y - t.y) < Math.hypot(e0.x - t.x, e0.y - t.y)) e0 = q;
        if (t.stock < t.d.stock * .15 || t.fuel < t.d.fuel * .2 || (t.supT === 'refill' && (t.stock < t.d.stock * .95 || t.fuel < t.d.fuel * .9))) {
          t.supT = 'refill'; t.sjob = null;
          if (Math.hypot(t.x - e0.x, t.y - e0.y) > 120 && (!t.path || !t.ord || Math.hypot(t.ord.x - e0.x, t.ord.y - e0.y) > 150)) G.order(S, [t], 'fast', e0.x, e0.y);
          continue;
        }
        t.supT = null;
        let j = t.sjob; if (j && (j.bunker ? j.dead || j.stock >= j.cap * .95 || t.stock < t.d.stock * .4 : (!j.alive || needOf(j) < .08 || taken.has(j) || danger(j)))) j = null;
        if (!j) { let bs = 0; for (const c of cand) { if (taken.has(c)) continue; const sc = needOf(c) * (c.d.cost + 30) / (400 + Math.hypot(c.x - t.x, c.y - t.y)); if (sc > bs) { bs = sc; j = c; } } }
        // nessuno da servire e camion ancora carico: porta scorte al bunker più vuoto
        if (!j && t.stock > t.d.stock * .7) { let bd = 2600; for (const b of bunkers) { if (taken.has(b)) continue; const d = Math.hypot(b.x - t.x, b.y - t.y); if (d < bd) { bd = d; j = b; } } }
        t.sjob = j; if (!j) continue;
        taken.add(j);
        if (Math.hypot(t.x - j.x, t.y - j.y) > (j.bunker ? 45 : 95)) {
          const tx = clamp(j.x + (side ? 30 : -30), 20, W - 20), ty = clamp(j.y + 20, 20, H - 20);
          if (!t.path || !t.ord || Math.hypot(t.ord.x - tx, t.ord.y - ty) > 60) G.order(S, [t], 'fast', tx, ty);
        } else if (t.path) G.stop([t]);
      }
      // Sanitari: con il rifornimento automatico lavorano da soli. Ogni mezzo va dal gruppo di feriti più vicino che nessun altro sta servendo,
      // si ferma un centinaio di metri più indietro (di più se lì vicino c'è il nemico: i barellieri arrivano a 220 m) e manda i barellieri; finito lì, passa al gruppo dopo.
      // Senza feriti da raccogliere segue la fanteria, qualche centinaio di metri dietro. Un ordine dato a mano vale per 45 secondi.
      { const meds = S.aiT && S.t - S.aiT[side] < 12 ? [] : U.filter(u => u.alive && u.side === side && u.d.med && u.rout <= 0 && !u.imm && !u.dry && S.t - u.manT > 45); // chi è comandato dall'IA ha già chi li manda
        if (meds.length) { const served = new Set(), bk = side ? 1 : -1;
          for (const m of U) if (m.alive && m.side === side && m.d.med && m.teams) for (const tm of m.teams) served.add(tm.w);
          for (const m of meds) {
            if (m.teams && m.teams.length) { if (m.path) G.stop([m]); m.mjob = 'cura'; continue; }          // i barellieri sono fuori: li aspetta dove sono
            let near = null, bd = 5000; for (const q of S.wnd) { if (q.side !== side || q.team || q.st === 4 || q.dead || q.done || served.has(q)) continue; const d = Math.hypot(q.x - m.x, q.y - m.y) * (q.st < 3 ? 1 : 1.25); if (d < bd) { bd = d; near = q; } }
            if (near) { for (const q of S.wnd) if (q.side === side && Math.hypot(q.x - near.x, q.y - near.y) < 160) served.add(q);
              const hot = foes.some(e => Math.hypot(e.x - near.x, e.y - near.y) < 450), off = hot ? 160 : 95, tx = clamp(near.x + bk * off, 30, W - 30), ty = clamp(near.y, 30, H - 30); m.mjob = 'feriti';
              if (Math.hypot(near.x - m.x, near.y - m.y) > off + 45) { if (!m.path || !m.ord || Math.hypot(m.ord.x - tx, m.ord.y - ty) > 90) G.order(S, [m], 'fast', tx, ty); }
              else if (m.path) G.stop([m]);
              continue; }
            // nessun ferito: resta a portata della fanteria che combatte, dietro di lei
            let cx = 0, cy = 0, n = 0; for (const f of U) if (f.alive && f.side === side && f.d.kind === 'inf' && !f.ride && f.rout <= 0) { cx += f.x; cy += f.y; n++; }
            m.mjob = null; if (!n) continue; cx /= n; cy /= n; let bf = null, bfd = 1e9; for (const f of U) if (f.alive && f.side === side && f.d.kind === 'inf' && !f.ride && f.rout <= 0) { const d = Math.hypot(f.x - m.x, f.y - m.y); if (d < bfd) { bfd = d; bf = f; } }
            if (bf && bfd > 650 && !m.path) { const tx = clamp(bf.x + bk * 320, 30, W - 30), ty = clamp(bf.y, 30, H - 30); if (!foes.some(e => Math.hypot(e.x - tx, e.y - ty) < 600)) { G.order(S, [m], 'fast', tx, ty); m.mjob = 'segue'; } }
          } } }
      for (const h of U) {
        if (!h.alive || h.side !== side || h.type !== 'heli' || h.dry) continue; const low = h.fuel < h.d.fuel * .25;
        if (!low && (h.path || h.ord || S.t - h.manT < 45 || needOf(h) < .7)) continue; if (low && h.goFuel && h.path) continue; h.goFuel = low;
        let tk = null, bd = 1e9; for (const t of trucks) { const d = Math.hypot(t.x - h.x, t.y - h.y); if (d < bd) { bd = d; tk = t; } }
        if (tk && bd > 110) G.order(S, [h], 'move', tk.x + 30, tk.y);
      }
    }
  }

  // Al riparo: chi è fermo allo scoperto mentre il nemico lo vede (o lo ha appena colpito) cerca riparo lì vicino. I fanti in un bosco,
  // in un paese, tra le macerie o in una trincea libera; i mezzi dietro un edificio, un bosco o un dosso che li nasconda dalla minaccia,
  // e se combattono alla pari restano dove sono. Chi ha appena ricevuto un ordine a mano lo rispetta.
  function takeCover(S) {
    const M = S.map, sec = Math.floor(S.t);
    for (const u of S.units) {
      if (!u.alive || u.d.kind === 'air' || u.d.depot || u.d.speed <= 0 || u.ride || u.rout > 0 || u.path || u.ord || u.inb || u.tr || u.cq || u.dig || u.job || u.flk || u.callT) continue;
      if ((u.id + sec) % 3 || S.t - (u.covT || -99) < 12 || S.t - u.manT < 25 || (u.d.w[0] && u.d.w[0].ind && u.fire)) continue;
      const th = threatOf(S, u, 1300), hit = S.t - u.lastHit < 10; if (!th && !hit) continue;
      const tc = G.terrAt(M, u.x, u.y), inf = u.d.kind === 'inf';
      if (inf && (tc === 1 || tc === 2 || tc === 7)) continue;
      if (!inf && u.engaged && u.hp > u.d.hp * .6 && !(th && th.d.w.some(w => w.pen >= u.d.armor + 1) && u.d.w.every(w => !w.r || apDmg(w, th, u.x, u.y) < .5))) continue;
      if (!inf && th && !G.los(S, th.x, th.y, u.x, u.y, eyeH(th), eyeH(u))) continue;   // già nascosto
      u.covT = S.t; let best = null, bs = -1e9;
      if (inf) for (const t of S.trenches) { if (t.occ) continue; const d = Math.hypot(t.x - u.x, t.y - u.y); if (d < 60 && 100 - d > bs) { bs = 100 - d; best = { t }; } }
      const R = inf ? 70 : 140;
      for (let r = 20; r <= R; r += inf ? 17 : 30) for (let k = 0; k < 12; k++) {
        const a = k / 12 * 6.283, x = clamp(u.x + Math.cos(a) * r, 15, W - 15), y = clamp(u.y + Math.sin(a) * r, 15, H - 15), c = G.terrAt(M, x, y);
        if (c === 3 || c === 6 || (!inf && c === 7)) continue;
        let sc = -r * .4;
        if (inf) sc += c === 1 || c === 2 || c === 7 ? 60 : -100; else sc += c === 1 ? 25 : c === 2 ? 30 : 0;
        if (th) { if (!G.los(S, th.x, th.y, x, y, eyeH(th), inf ? 1.2 : eyeH(u))) sc += inf ? 25 : 80; else if (!inf) sc -= 60; sc += ((x - th.x) * (u.x - th.x) + (y - th.y) * (u.y - th.y)) / (Math.hypot(u.x - th.x, u.y - th.y) || 1) * .05; }
        if (sc > bs) { bs = sc; best = { x, y }; }
      }
      if (!best || (!best.t && bs < (inf ? 20 : 10))) continue;
      if (best.t) { const t = best.t; u.ord = { k: 'trench', t, x: t.x, y: t.y, tgt: null }; u.path = G.findPath(M, u.x, u.y, t.x, t.y, 'inf', false); u.pi = 0; }
      else { u.ord = { k: 'move', x: best.x, y: best.y, tgt: null, cov: true }; u.path = G.findPath(M, u.x, u.y, best.x, best.y, G.pk(u), false); u.pi = 0; }
      S.ev.push({ k: 'cover', u });
    }
  }
  // Aggiramento: una squadra di fucilieri che ingaggia fanti al riparo tra 60 e 380 m divide gli uomini. Metà tiene il nemico inchiodato
  // col fuoco di copertura (soppressione più forte), metà gira di nascosto sul fianco, dove la linea di vista dal nemico è coperta.
  // Dal fianco il riparo non conta più e il nemico spesso cede.
  function flanks(S) {
    for (const u of S.units) {
      if (!u.alive || u.type !== 'inf') continue;
      const f = u.flk;
      if (f) { if (f.e.spotted) f.seen = S.t; if (f.ph !== 'back' && (!f.e.alive || f.e.rout > 0 || u.mv || u.rout > 0 || u.ride || S.t - f.t0 > 95 || S.t - (f.seen || f.t0) > 30)) f.ph = 'back';
        if (f.ph === 'back' && Math.hypot(f.x - u.x, f.y - u.y) < 5) u.flk = null; continue; }
      if (u.type !== 'inf') continue;
      if (u.mv || u.ride || u.cq || u.hold || u.rout > 0 || u.st >= 2 || u.hp < 6 || Math.random() > .3) continue;   // la base di fuoco può restare in casa o in trincea
      let e = u.wt[0] && u.wt[0].d.kind === 'inf' ? u.wt[0] : null;
      if (!e) { let bd = 380; for (const q of S.units) { if (!q.alive || q.side === u.side || !q.spotted || q.d.kind !== 'inf' || q.ride) continue; const dd = Math.hypot(q.x - u.x, q.y - u.y); if (dd < bd) { bd = dd; e = q; } } }
      if (!e) continue;
      const d = Math.hypot(e.x - u.x, e.y - u.y); if (d > 380 || d < 60) continue;
      const a0 = Math.atan2(u.y - e.y, u.x - e.x); let best = null, bs = -1e9;
      for (const sg of [-1, 1]) for (const da of [1.2, 1.6]) {
        const a = a0 + sg * da, r = Math.min(170, d * .55 + 40), x = e.x + Math.cos(a) * r, y = e.y + Math.sin(a) * r; if (x < 15 || y < 15 || x > W - 15 || y > H - 15) continue;
        const c = G.terrAt(S.map, x, y); if (c === 3 || c === 6) continue;
        let sc = (c === 1 || c === 2 || c === 7 ? 40 : 0) - Math.hypot(x - u.x, y - u.y) * .08;
        if (!G.los(S, e.x, e.y, (u.x + x) / 2, (u.y + y) / 2, eyeH(e), 1.2)) sc += 35;
        if (sc > bs) { bs = sc; best = { x, y }; }
      }
      if (!best) continue;
      u.flk = { x: u.x, y: u.y, tx: best.x, ty: best.y, ph: 'go', e, t0: S.t }; S.ev.push({ k: 'flank', u, e });
    }
  }

  // Ogni secondo: riparazioni dell'equipaggio, serbatoi quasi vuoti, mezzi malconci che vanno a farsi riparare o si nascondono,
  // polvere che tradisce chi si muove, filo spinato steso o tagliato a mano, trincee rimesse a posto, mine scoperte.
  function upkeep(S) {
    const U = S.units, M = S.map, sec = Math.floor(S.t), dust = (S.env && S.env.dust) || 0;
    for (const u of U) {
      if (!u.alive) continue; const d = u.d;
      if (u.imm && S.t - u.lastHit > 15 && (u.fixT = (u.fixT || 0) + 1) >= 90) { u.imm = false; S.ev.push({ k: 'fixed', u, c: 'imm', self: 1 }); }
      if (d.fuel && !u.ret && !d.stock && u.fuel < d.fuel * .15 && !u.dry && S.t - u.manT > 30 && d.kind === 'veh') u.retReq = 'fuel';
      if (u.retReq) {
        const why = u.retReq; u.retReq = null;
        if (!u.imm && !u.dry && u.rout <= 0 && d.speed > 0 && !d.depot && !u.job) {
          let best = null, bd = 2600;
          for (const q of U) if (q.alive && q.side === u.side && q !== u && q.d.stock && q.stock > 40) { const dd = Math.hypot(q.x - u.x, q.y - u.y); if (dd < bd) { bd = dd; best = q; } }
          for (const b of S.blds) if (b.bunker && !b.dead && b.side === u.side && b.stock > 60) { const dd = Math.hypot(b.x - u.x, b.y - u.y); if (dd < bd) { bd = dd; best = b; } }
          if (best && bd < 150) continue;                                                   // ha già i rifornimenti accanto
          if (!best && why === 'fuel') { if (S.t - (u.lfT || -99) > 60) { u.lfT = S.t; S.ev.push({ k: 'lowfuel', u }); } continue; }   // nessun rifornimento a portata: si resta dove si è
          u.ret = { why, t: S.t, to: best }; u.fire = null;
          if (best) G.order(S, [u], 'fast', clamp(best.x + (u.side ? 35 : -35) + (u.id % 5 - 2) * 14, 15, W - 15), clamp(best.y + (u.id % 3 - 1) * 28, 15, H - 15));
          else { const h = hideSpot(S, u); G.order(S, [u], 'move', h.x, h.y); u.ret.hide = true; }
          S.ev.push({ k: 'retreat', u, why, hide: !best });
        }
      }
      if (u.ret && ((u.ret.why === 'fuel' ? u.fuel > d.fuel * .6 : u.hp >= d.hp * .85) || S.t - u.ret.t > (u.ret.hide ? 70 : 260) || (u.ret.to && u.ret.to.alive === false))) { const hid = u.ret.hide; u.ret = null; if (!hid) S.ev.push({ k: 'retdone', u }); }
      // La polvere: un mezzo che corre fuori strada su terreno asciutto alza una nuvola che si vede da chilometri, sopra siepi e case.
      if (dust >= .35 && !u.spotted && u.mv && d.kind !== 'air' && (d.kind === 'veh' || u.ride) && (u.id + sec) % 2 === 0) { const tc = G.terrAt(M, u.x, u.y);
        if (tc !== 4 && tc !== 5 && tc !== 1) { let ob = null, bd = 1200 + 2600 * dust; for (const f of U) { if (!f.alive || f.side === u.side || f.d.jet) continue; const dd = Math.hypot(f.x - u.x, f.y - u.y); if (dd < bd) { bd = dd; ob = f; } }
          if (ob && G.los(S, ob.x, ob.y, u.x, u.y, eyeH(ob), 14)) { u.ghost = { x: u.x + (Math.random() - .5) * 90, y: u.y + (Math.random() - .5) * 90, t: S.t, dust: true }; u.dustT = S.t; } } }
      if (u.wire) {
        if (u.mv || u.rout > 0 || u.ride || u.inb || u.cq) u.wire = null;
        else if ((u.wire.t += u.st >= 2 ? .3 : u.engaged ? .5 : 1) >= 45) {
          u.wire = null; let a = u.tr ? u.tr.a : u.side ? Math.PI : 0, bd = 2500; if (!u.tr) for (const e of U) if (e.alive && e.side !== u.side && e.spotted && e.d.kind !== 'air') { const dd = Math.hypot(e.x - u.x, e.y - u.y); if (dd < bd) { bd = dd; a = Math.atan2(e.y - u.y, e.x - u.x); } }
          const fx = Math.cos(a), fy = Math.sin(a); let n = 0; for (let o = -20; o <= 20; o += 5) if (setObs(S, M.idx(clamp(u.x + fx * 26 - fy * o, 5, W - 5), clamp(u.y + fy * 26 + fx * o, 5, H - 5)), 'wire', u.side)) n++;
          S.ev.push({ k: 'wiredone', u, n });
        }
      }
      if (u.want) {
        if (S.t - u.want.t > 150 || u.rout > 0) u.want = null;
        else if (!u.mv && !u.ride && u.st < 2 && d.kind === 'inf') { const cx = (u.x / C) | 0, cy = (u.y / C) | 0; let wk = -1;
          for (let dy = -2; dy <= 2 && wk < 0; dy++) for (let dx = -2; dx <= 2; dx++) { const X = cx + dx, Y = cy + dy; if (X >= 0 && Y >= 0 && X < M.gw && Y < M.gh && M.terr[Y * M.gw + X] === 9) { wk = Y * M.gw + X; break; } }
          if (wk < 0) u.want = null;
          else if ((u.cutT = (u.cutT || 0) + 1) >= 18) { u.cutT = 0; const wx = wk % M.gw, wy = wk / M.gw | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = wx + dx, Y = wy + dy; if (X >= 0 && Y >= 0 && X < M.gw && Y < M.gh && M.terr[Y * M.gw + X] === 9) clearObs(S, Y * M.gw + X, 'cut'); }
            const w = u.want; u.want = null; S.ev.push({ k: 'wirecut', u }); G.order(S, [u], w.k, w.x, w.y); } }
      }
      if (S.mines.size && (u.id + sec) % 2 === 0) { const r = d.mcl ? 80 : u.type === 'rec' || d.clr || d.digger ? 60 : d.kind === 'inf' && !u.ride && !u.mv ? 25 : 0; if (r) reveal(S, u.side, u.x, u.y, r, d.mcl ? 1 : r >= 60 ? .6 : .15); }
    }
    // Trincee franate: chi le occupa le rimette a posto a mano quando non è sotto il fuoco (più di un minuto per un tratto crollato).
    for (const t of S.trenches) { if (!(t.col > 0)) continue; const o = t.occ; if (!o || !o.alive || o.engaged || o.st >= 1 || S.t - o.lastHit < 10) continue;
      const c0 = t.col; t.col = Math.max(0, t.col - 1 / 75); if (t.col <= 0) fixTrench(S, t); else if (c0 >= .5 && t.col < .5) { t.blk = false; if (t.hits && t.hits.length > 1) t.hits.shift(); S.ev.push({ k: 'trcol', t, x: t.x, y: t.y, fix: 1 }); } }
  }
  // Quanti metri una pedina sta sopra il terreno che ha attorno (per dire al giocatore se la posizione domina).
  G.vantage = function (S, u) { const M = S.map; let m = 0, n = 0; for (let a = 0; a < 8; a++) for (const r of [300, 700]) { const x = u.x + Math.cos(a * .785) * r, y = u.y + Math.sin(a * .785) * r; if (x < 0 || y < 0 || x >= W || y >= H) continue; m += M.hc[M.idx(x, y)]; n++; } return n ? M.hc[M.idx(u.x, u.y)] - m / n : 0; };

  function everySecond(S) {
    const U = S.units, M = S.map;
    // Il radar acceso emette: ogni tanto il nemico ne intercetta il segnale e lo localizza a grandi linee.
    for (const u of U) if (u.alive && u.d.radar && u.still >= 6 && !u.spotted && (u.emT = (u.emT || Math.random() * 20) - 1) <= 0) { u.emT = 18 + Math.random() * 14; u.ghost = { x: u.x + (Math.random() - .5) * 500, y: u.y + (Math.random() - .5) * 500, t: S.t, arty: true, emit: true }; }
    // Controbatteria automatica: i pezzi con l'ordine attivo tirano da soli sulle postazioni appena localizzate dal radar.
    for (const u of U) {
      if (!u.alive || !u.cb || u.fire || u.mv || u.rout > 0 || !u.d.w[0] || !u.d.w[0].ind || u.ammo[0] <= 0) continue;
      const w = u.d.w[0]; let best = null;
      for (const l of S.locs[u.side]) { if (S.t - l.t > 25 || l.n >= 2) continue; const d = Math.hypot(l.x - u.x, l.y - u.y); if (d > w.r || d < w.min) continue; if (!best || l.t > best.t) best = l; }
      if (best && !G.orderFire(S, u, best.x, best.y, false)) { best.n++; u.cbT = S.t; S.ev.push({ k: 'cbfire', u, x: best.x, y: best.y }); }
    }
    for (const L of S.locs) for (let i = L.length - 1; i >= 0; i--) if (S.t - L[i].t > 90) L.splice(i, 1);
    // Comandanti vicini e rifornimenti.
    for (const u of U) { if (!u.alive) continue; u.led = false; for (const c of U) if (c.alive && c.d.cmd && c.side === u.side && c !== u && Math.hypot(c.x - u.x, c.y - u.y) < 400) { u.led = true; break; } }
    for (const s of U) {
      if (!s.alive || !s.d.stock) continue;
      if (s.d.depot) s.stock = Math.min(s.d.stock, s.stock + 6);          // al deposito arrivano scorte dalle retrovie
      else {
        if (M.entries[s.side].some(e => Math.hypot(s.x - e.x, s.y - e.y) < 170)) { s.stock = Math.min(s.d.stock, s.stock + 30); s.fuel = s.d.fuel; s.dry = false; }
        for (const p of U) if (p.alive && p.d.depot && p.side === s.side && p.stock > 0 && Math.hypot(p.x - s.x, p.y - s.y) < 80) { const q = Math.min(45, p.stock, s.d.stock - s.stock); s.stock += q; p.stock -= q; s.fuel = s.d.fuel; s.dry = false; }
        for (const b of S.blds) if (b.bunker && !b.dead && b.side === s.side && !s.mv && Math.hypot(b.x - s.x, b.y - s.y) < 60) {
          if (s.sjob === b && b.stock < b.cap && s.stock > s.d.stock * .35) { const q = Math.min(40, b.cap - b.stock, s.stock - s.d.stock * .3); b.stock += q; s.stock -= q; }   // scarica nel bunker
          else if (s.stock < s.d.stock * .3 && b.stock > 60) { const q = Math.min(40, b.stock - 50, s.d.stock - s.stock); s.stock += q; b.stock -= q; } }
      }
      if (s.mv || s.stock <= 0) continue;
      for (const u of U) {
        if (u === s || !u.alive || u.side !== s.side || u.d.jet || u.mv || S.t - u.lastHit < 6 || Math.hypot(u.x - s.x, u.y - s.y) > 130) continue;
        for (let i = 0; i < u.d.w.length; i++) { const w = u.d.w[i]; if (w.ammo && u.ammo[i] < w.ammo && s.stock >= w.sc) { u.ammo[i]++; s.stock -= w.sc; } }
        if (u.d.icpt && u.d.icpt.iam && u.iam < u.d.icpt.iam && s.stock >= u.d.icpt.isc) { u.iam = Math.min(u.d.icpt.iam, u.iam + 2); s.stock -= u.d.icpt.isc; }
        if (u.hp < u.d.hp && s.stock >= 4) { u.hp = Math.min(u.d.hp, u.hp + .25); s.stock -= 4; u.fed = S.t; }
        service(S, u, s);
      }
    }
    // I bunker riforniscono chi li presidia e chi sta loro accanto, finché hanno scorte.
    for (const b of S.blds) {
      if (!b.bunker || b.dead || b.stock < 2) continue;
      for (const u of U) {
        if (!u.alive || u.side !== b.side || u.d.jet || u.d.kind === 'air' || u.mv || S.t - u.lastHit < 6 || Math.hypot(u.x - b.x, u.y - b.y) > 90) continue;
        for (let i = 0; i < u.d.w.length; i++) { const w = u.d.w[i]; if (w.ammo && u.ammo[i] < w.ammo && b.stock >= w.sc && w.sc < 999) { u.ammo[i]++; b.stock -= w.sc; } }
        if (u.hp < u.d.hp && b.stock >= 4) { u.hp = Math.min(u.d.hp, u.hp + .2); b.stock -= 4; u.fed = S.t; }
        service(S, u, b);
      }
    }
    if (S.compDirty && M.recomp && S.t - (S.compT || -9) > 4) { M.recomp(); S.compDirty = false; S.compT = S.t; }
    for (const u of U) {
      if (!u.alive) continue;
      // il mezzo richiamato arriva: la squadra sale
      if (u.callT && S.t >= u.callT) { if (S.t - u.lastHit > 5 && !u.inb && !u.cq && u.rout <= 0) { leave(u); u.dig = null; u.mnt = u.ride = true; u.callT = 0; S.ev.push({ k: 'mount', u, x: u.x, y: u.y }); if (u.path && u.path.length) { const e = u.path[u.path.length - 1]; u.path = G.findPath(M, u.x, u.y, e.x, e.y, 'veh', false); u.pi = 0; } } else u.callT = S.t + 3; }
      // Il genio sgombera le macerie che ha attorno (due celle al secondo); con un ordine libera un'area, da solo le strade bloccate vicine.
      if (u.d.clr && u.rout <= 0) {
        let n = 0; const cx = (u.x / C) | 0, cy = (u.y / C) | 0;
        for (let dy = -2; dy <= 2 && n < 2; dy++) for (let dx = -2; dx <= 2 && n < 2; dx++) { const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= M.gw || Y >= M.gh) continue; const k = Y * M.gw + X, tk = M.terr[k]; if (tk === 7) { clearDeb(S, k); n++; } else if (tk === 8 || tk === 9) { const o = S.obs.get(k); if (o && (o.side !== u.side || u.clr) && (tk === 9 || (u.tT = (u.tT || 0) + 1) >= 3)) { u.tT = 0; clearObs(S, k, 'eng'); n++; } } }
        if (u.d.mcl && u.swp && !u.path) { let bk = -1, bd = 1e9; for (const [k, m] of S.mines) { if (m.side === u.side) continue; const c = M.center(k); if (Math.hypot(c.x - u.swp.x, c.y - u.swp.y) > u.swp.r) continue; const d = Math.hypot(c.x - u.x, c.y - u.y); if (d < bd) { bd = d; bk = k; } }
          if (bk < 0) { S.ev.push({ k: 'swpdone', u }); u.swp = null; } else { const c = M.center(bk); u.path = G.findPath(M, u.x, u.y, c.x, c.y, 'eng', false); u.pi = 0; } }
        if (!u.clr && !u.path && S.deb.size && S.t - u.manT > 60 && (u.id + Math.floor(S.t)) % 4 === 0) {
          let bk = -1, bd = 1300; for (const [k, o] of S.deb) { if (o !== 4 && o !== 5) continue; const c = M.center(k), d = Math.hypot(c.x - u.x, c.y - u.y); if (d < bd) { bd = d; bk = k; } }
          if (bk >= 0) { const c = M.center(bk); u.clr = { x: c.x, y: c.y, r: 40, auto: true }; }
        }
        if (u.clr && !u.path) {
          let bk = -1, bd = 1e9; for (const mp of [S.deb, S.obs]) for (const [k] of mp) { const c = M.center(k); if (Math.hypot(c.x - u.clr.x, c.y - u.clr.y) > u.clr.r) continue; const d = Math.hypot(c.x - u.x, c.y - u.y); if (d < bd) { bd = d; bk = k; } }
          if (bk < 0) { if (!u.clr.auto) S.ev.push({ k: 'clrdone', u }); u.clr = null; }
          else if (bd > 16) { const c = M.center(bk); u.path = G.findPath(M, u.x, u.y, c.x, c.y, 'eng', false); u.pi = 0; }
        }
      }
    }
    // Paura dei carri: fanti allo scoperto, senza armi controcarro, con un corazzato nemico a meno di 160 m.
    for (const u of U) {
      if (!u.alive || u.d.kind !== 'inf' || u.inb || u.rout > 0) continue;
      const at = u.d.w.some((w, i) => w.hardOnly && (!w.ammo || u.ammo[i] > 0)); if (at) continue;
      for (const e of U) if (e.alive && e.side !== u.side && e.spotted && e.d.kind === 'veh' && e.d.armor > 0 && e.d.w.length && Math.abs(e.x - u.x) < 160 && Math.hypot(e.x - u.x, e.y - u.y) < 160) { u.sup = Math.min(100, u.sup + (u.tr ? 4 : 9) * S.supMul[u.side]); u.lastHit = Math.max(u.lastHit, S.t - 2); break; }
    }
    takeCover(S); flanks(S); burnTick(S); upkeep(S);
    // Scavo: prima le buche (riparo leggero), poi la trincea. Sotto il fuoco si scava piano; se ci si muove si ricomincia.
    for (const u of U) {
      if (!u.alive || !u.dig) continue;
      if (u.mv || u.rout > 0 || u.inb || u.cq) { u.dig = null; continue; }
      u.dig.t += u.st >= 2 ? .3 : u.engaged ? .6 : 1;
      const lvl = Math.min(u.dig.goal || 2, u.dig.t >= DIG3 ? 3 : u.dig.t >= DIG2 ? 2 : u.dig.t >= DIG1 ? 1 : 0);
      if (lvl && (!u.tr || u.tr.lvl < lvl)) {
        if (!u.tr) {
          let a = u.side ? Math.PI : 0, bd = 2500; for (const e of U) if (e.alive && e.side !== u.side && e.spotted && e.d.kind !== 'air') { const dd = Math.hypot(e.x - u.x, e.y - u.y); if (dd < bd) { bd = dd; a = Math.atan2(e.y - u.y, e.x - u.x); } }
          u.tr = { id: S.nextId++, x: u.x, y: u.y, a, lvl, occ: u, side: u.side, len: u.type === 'at' ? 10 : 20 }; S.trenches.push(u.tr); if (S.trenches.length > 160) { const k = S.trenches.findIndex(t => !t.occ); if (k >= 0) S.trenches.splice(k, 1); }
        } else u.tr.lvl = lvl;
        S.ev.push({ k: 'trench', u, t: u.tr, lvl });
      }
      if (lvl >= (u.dig.goal || 2)) u.dig = null;
    }
    // Sanitari: da fermi mandano fuori fino a due squadre di barellieri, al ferito più vicino entro 260 m; la loro vicinanza accelera il primo soccorso.
    if (S.wnd.length) {
      for (const w of S.wnd) w.med = false;
      for (const m of U) {
        if (!m.alive || !m.d.med) continue; const T = m.teams || (m.teams = []);
        for (const w of S.wnd) if (w.side === m.side && Math.hypot(w.x - m.x, w.y - m.y) < 70) w.med = true;
        if (m.mv || m.rout > 0 || T.length >= 2) continue;
        let best = null, bd = 260; for (const w of S.wnd) { if (w.side !== m.side || w.team || w.st === 4 || w.st === 1) continue; const d = Math.hypot(w.x - m.x, w.y - m.y) * (w.st === 3 ? 1.15 : 1); if (d < bd) { bd = d; best = w; } }
        if (best) { const tm = { w: best, x: m.x, y: m.y, ph: 0, c: 0, face: 0 }; best.team = tm; T.push(tm); S.ev.push({ k: 'wteam', m, x: m.x, y: m.y }); }
      }
    }
    // Gli incendi nel bosco si allargano piano alle celle vicine, per qualche passo.
    for (const f of S.fires) {
      if (!f.gen || f.gen > 3 || f.t < 4 || Math.random() > .06 * dryK(S)) continue;
      const nx = f.x + ((Math.random() * 3 | 0) - 1) * C, ny = f.y + ((Math.random() * 3 | 0) - 1) * C; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const i = M.idx(nx, ny); if (M.terr[i] !== 1) continue;
      const c = M.center(i); M.terr[i] = 0; M.oh[i] = 0; S.lv = (S.lv || 0) + 1; S.cleared.push(i); S.ev.push({ k: 'clear', i, x: c.x, y: c.y, burn: 1 }); addFire(S, c.x, c.y, 14 + Math.random() * 18, .7, false, f.gen + 1);
    }
    // Capisaldi: serve un Comando fermo dentro il cerchio.
    for (const z of S.zones) {
      let c0 = 0, c1 = 0; const hb = [0, 0];
      for (const u of U) if (u.alive && u.d.cmd && u.rout <= 0 && !u.mv && Math.hypot(u.x - z.x, u.y - z.y) < z.r) { if (u.side) c1++; else c0++; }
      // Un bunker presidiato dentro il cerchio tiene il caposaldo a chi lo possiede già, anche senza Comando, e lo contende al nemico.
      for (const b of S.blds) if (b.bunker && !b.dead && b.occ && b.occ.alive && b.occ.rout <= 0 && Math.hypot(b.x - z.x, b.y - z.y) < z.r) hb[b.occ.side]++;
      const p0 = c0 > 0 || (hb[0] > 0 && z.own === 0), p1 = c1 > 0 || (hb[1] > 0 && z.own === 1);
      z.cont = p0 && p1; z.bk = hb[0] || hb[1] ? (hb[0] ? 0 : 1) : -1;
      const s = z.cont ? -2 : p0 ? 0 : p1 ? 1 : -1;
      if (s >= 0) {
        if (z.own === s) { z.prog = 1; z.cs = s; }
        else {
          if (z.cs !== s) { z.cs = s; z.prog = 0; }
          z.prog += 1 / 8;
          if (z.prog >= 1) { z.own = s; z.prog = 1; S.ev.push({ k: 'cap', z, side: s }); }
        }
      } else if (s === -1) {
        if (z.own >= 0 && z.cs === z.own) { z.prog -= 1 / 10; if (z.prog <= 0) { S.ev.push({ k: 'uncap', z, side: z.own }); z.own = -1; z.prog = 0; z.cs = -1; } }
        else if (z.own >= 0) { z.cs = z.own; z.prog = 1; }
        else { z.prog = Math.max(0, z.prog - .1); if (!z.prog) z.cs = -1; }
      }
    }
    // Fine partita.
    if (S.winner < 0) {
      const m = S.opts.mode; let w = -1;
      if (m === 'conq') for (let s = 0; s < 2; s++) { S.score[s] = S.zones.filter(z => z.own === s).length; S.conqT[s] = S.zones.every(z => z.own === s && !z.cont) ? S.conqT[s] + 1 : 0; if (S.conqT[s] >= 20) w = s; }
      else if (m === 'dest') for (let s = 0; s < 2; s++) { S.score[s] = S.stats[1 - s].lostVal; if (S.t > 30 && !U.some(u => u.alive && u.side === s && !u.d.jet && !u.d.depot) && !G.canBuy(S, s)) w = 1 - s; }
      else if (S.score[0] >= S.goal || S.score[1] >= S.goal) w = S.score[0] === S.score[1] ? 2 : S.score[0] > S.score[1] ? 0 : 1;
      if (w < 0 && S.t >= S.limit) w = S.score[0] === S.score[1] ? 2 : S.score[0] > S.score[1] ? 0 : 1;
      if (w >= 0) { S.winner = w; S.phase = 'over'; S.ev.push({ k: 'over' }); }
    }
  }

  // dal mondo 3D: colpi del giocatore al mirino, crolli veri, uomini caduti sotto il fuoco
  G.hurtExt = (S, e, dm, sup, src) => { if (e && e.alive) hurt(S, e, dm, sup, src); };
  G.blastExt = (S, x, y, w, side, src) => blast(S, x, y, w, side, src);
  G.collapseExt = (S, b, src) => { if (!b.dead) collapse(S, b, src); };
  G.apDmgExt = apDmg;
  G.zoneValue = function (S, side) { let v = 0; for (const z of S.zones) if (z.own === side && !z.cont) v += z.val; return v; };
  G.income = function (S, side) { if (S.opts.mode === 'dest') return 0; return Math.round((34 + G.zoneValue(S, side) * (S.opts.mode === 'kill' ? 4 : 2.5)) * (side ? S.aiMul : 1)); };
  G.canBuy = (S, s) => Object.keys(S.avail[s]).some(t => S.avail[s][t] > 0 && S.defs[s][t].cost > 0 && S.defs[s][t].cost <= S.pts[s] && !S.defs[s][t].depot);

  G.startBattle = function (S) { if (S.phase === 'deploy') { S.phase = 'battle'; vision(S, 3); } };

  G.step = function (S, dt) {
    if (S.phase !== 'battle') return;
    S.t += dt;
    const A = S.acc, U = S.units;
    if ((A.vis += dt) >= .3) { vision(S, A.vis); A.vis = 0; }
    if ((A.tg += dt) >= .25) { A.tg = 0; targeting(S); }
    for (let i = 0; i < U.length; i++) { const u = U[i]; if (!u.alive) continue; if (u.brn) { burnUnit(S, u, dt); if (!u.alive) continue; } move(S, u, dt); fire(S, u, dt); if (!u.d.jet) morale(S, u, dt); }
    separate(S); if (S.map.brAx && S.map.brs.length) for (const u of S.units) if (u.alive && u.d.kind !== 'air') onBridge(S.map, u, 0); /* chi è stato spinto di lato da un vicino torna subito sull'impalcato */ wounded(S, dt); medics(S, dt); if (S.cqs.length) closeCombat(S, dt);
    if (S.secs.length) { for (const q of S.secs) if (!q.done && S.t >= q.t) { q.done = true; blast(S, q.x, q.y, G.SECB, 2, null); S.ev.push({ k: 'sec', u: q.u, x: q.x, y: q.y, i: q.i, n: q.n }); } if (S.secs.some(q => q.done)) S.secs = S.secs.filter(q => !q.done); }
    let any = false;
    if ((A.ad = (A.ad || 0) + dt) >= .2) { airDefense(S, A.ad); A.ad = 0; }
    for (let i = 0; i < S.shots.length; i++) {
      const s = S.shots[i]; if (s.done) { any = true; continue; } s.t += dt;
      if (s.guide && s.hit && s.src.d.kind !== 'air' && (s.src.mv || !s.src.alive)) s.hit = false;
      if (s.t >= s.dur) { s.done = true; any = true; impact(S, s); }
      else if (!s.wh && s.w.ind && s.dur > 1.3 && s.dur - s.t < 1.1) { s.wh = true; S.ev.push({ k: 'whistle', x: s.x1, y: s.y1 }); }
    }
    if (any) S.shots = S.shots.filter(s => !s.done);
    for (const f of S.fx) f.t += dt; if (S.fx.length && S.fx.some(f => f.t > f.dur)) S.fx = S.fx.filter(f => f.t <= f.dur);
    for (const k of S.smokes) k.t += dt; if (S.smokes.length && S.smokes.some(k => k.t > k.dur)) S.smokes = S.smokes.filter(k => k.t <= k.dur);
    for (const f of S.fires) f.t += dt; if (S.fires.length && S.fires.some(f => f.t > f.dur)) S.fires = S.fires.filter(f => f.t <= f.dur);
    if ((A.sec += dt) >= 1) { A.sec = 0; everySecond(S); const M = S.map; if (M.icov && (S.lv || 0) !== M.icLv && S.t - (M.icT || 0) > 20) { M.icov = null; M.icLv = S.lv || 0; M.icT = S.t; } }
    if ((A.sup = (A.sup || 0) + dt) >= 2) { A.sup = 0; supplyRun(S);
      for (const w of S.works) if (w.k === 'br' && !w.done && !S.units.some(u => u.alive && u.job === w)) { w.done = w.dead = true; S.ev.push({ k: 'mbcancel', wk: w }); } } // un ponte lasciato a metà si perde
    if ((A.inc += dt) >= 5) {
      A.inc = 0;
      for (let s = 0; s < 2; s++) { S.pts[s] += G.income(S, s); if (S.opts.mode === 'zone') S.score[s] += G.zoneValue(S, s); }
    }
    for (let s = 0; s < 2; s++) if (S.strikeCd[s] > 0) S.strikeCd[s] = Math.max(0, S.strikeCd[s] - dt);
    for (let i = 0; i < U.length; i++) if (!U[i].alive) { S.units = U.filter(u => u.alive); break; }
  };

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  // Punto riparato dentro un caposaldo, dal lato di casa.
  function coverPoint(M, z, home) {
    let best = { x: z.x, y: z.y }, bs = -1e9;
    const hx = home.x - z.x, hy = home.y - z.y, hl = Math.hypot(hx, hy) || 1;
    // Solo celle che un mezzo raggiunge davvero da casa: una corte chiusa tra le case è un bel riparo, ma non ci si entra.
    const cp = M.comp && M.comp.veh, main = cp ? cp[M.near(home.x, home.y, 'veh')] : 0;
    for (let y = z.y - z.r; y <= z.y + z.r; y += C) for (let x = z.x - z.r; x <= z.x + z.r; x += C) {
      if (x < 20 || y < 20 || x > W - 20 || y > H - 20) continue;
      const d = Math.hypot(x - z.x, y - z.y); if (d > z.r * .72) continue;
      const c = G.terrAt(M, x, y); if (c === 3 || c === 6 || (cp && cp[M.idx(x, y)] !== main)) continue;
      const s = (c === 1 || c === 2 ? 60 : 0) + ((x - z.x) * hx + (y - z.y) * hy) / hl * .5 - d * .15;
      if (s > bs) { bs = s; best = M.center(M.idx(x, y)); }
    }
    return best;
  }

  function AI(S, side) {
    this.S = S; this.side = side; this.acc = Math.random(); this.next = null; this.objT = 0; this.airSeen = false; this.mslSeen = false;
    this.iv = side === 1 ? [3.5, 2.2, 1.5][S.opts.diff] || 1.5 : 1.5;   // ogni quanto l'avversario ripensa (s): la recluta reagisce tardi
    this.home = S.map.home[side];
    this.zs = S.zones.map((z, i) => i).sort((a, b) => dist(S.zones[a], this.home) - dist(S.zones[b], this.home));
    this.hold = S.zones.map(z => coverPoint(S.map, z, this.home));
  }

  AI.prototype.deploy = function () {
    const S = this.S, s = this.side;
    // Tre colonne, una davanti a ogni ingresso, già avanzate fin dove lo schieramento lo permette.
    const list = ['cmd', 'cmd', 'cmd', 'rec', 'tank', 'inf', 'inf', 'ifv', 'aa', 'tank', 'mort', 'inf', 'at', 'apc', 'heavy', 'inf', 'sup', 'tank', 'ifv', 'snp', 'at', 'inf', 'rad', 'cram',
      'rec', 'tank', 'lt', 'ifv', 'inf', 'sup', 'how', 'mpd', 'inf', 'atv', 'tank', 'heavy', 'apc', 'inf', 'sam', 'mort', 'rec', 'tank', 'inf', 'ifv', 'mlrs', 'inf', 'tank', 'cmd', 'cru', 'inf', 'ifv', 'tank', 'at'];
    const es = S.map.entries[s], fx = s ? W * .8 + 60 : W * .2 - 60;
    // Due depositi nelle retrovie, ai lati, e i mezzi del genio.
    for (const fy of [.3, .7]) G.buy(S, s, 'dep', s ? W - 120 - Math.random() * 200 : 120 + Math.random() * 200, G.clamp(H * fy + (Math.random() - .5) * 300, 80, H - 80));
    list.splice(18, 0, 'dig', 'eng', 'mcl'); list.splice(34, 0, 'mnl', 'obs'); list.splice(44, 0, 'dig', 'tos');
    { const M = S.map; let wet = 0; for (let k = 0; k < M.terr.length; k += 7) if (M.terr[k] === 3 || M.terr[k] === 5) wet++; if (wet > 40) list.splice(22, 0, 'brg'); } // dove c'è un fiume, i pontieri vengono dietro
    // Se lo schieramento non ha una pedina, al suo posto ne schiera una simile (un deck su ruote non ha carri: blindati e carri leggeri).
    const alt = { tank: ['lt', 'ifv', 'apc'], heavy: ['tank', 'lt', 'atv'], ifv: ['apc', 'lt'], apc: ['ifv', 'inf'], lt: ['tank', 'apc'], atv: ['at'], mlrs: ['how', 'mort'], how: ['mort'], mort: ['how'], aa: ['mpd'], snp: ['inf'], mpd: ['aa'] };
    list.forEach((t0, i) => {
      let t = t0; if (G.buyCheck(S, s, t)) t = (alt[t0] || []).find(q => !G.buyCheck(S, s, q)); if (!t) return;
      const e = es[i % es.length], back = t === 'how' || t === 'mlrs' || t === 'sup' || t === 'mort' || t === 'dig' || t === 'eng' || t === 'brg' || t === 'mcl' || t === 'mnl' || t === 'obs' || t === 'tos' || t === 'rad' || t === 'cram' || t === 'sam' || t === 'abm' || t === 'tbm' || t === 'cru' || t === 'irbm';
      G.buy(S, s, t, G.clamp(fx + (s ? 1 : -1) * ((back ? 700 : 60) + Math.random() * 420), 60, W - 60), G.clamp(e.y + (Math.random() - .5) * 760, 60, H - 60));
    });
  };

  AI.prototype.think = function (dt) {
    (this.S.aiT || (this.S.aiT = [-99, -99]))[this.side] = this.S.t;
    if ((this.acc += dt) < this.iv) return;
    this.acc = 0;
    const S = this.S, s = this.side; if (S.phase !== 'battle') return;
    const mine = S.units.filter(u => u.alive && u.side === s && !u.d.jet);
    const foes = S.units.filter(u => u.alive && u.side !== s && u.spotted && !u.d.jet);
    if (foes.some(f => f.d.kind === 'air')) this.airSeen = true;
    if (S.shots.some(q => q.side !== s && (q.k === 'bm' || q.k === 'cm' || q.k === 'hgv'))) this.mslSeen = true;
    this.buy(mine);
    this.mounts(mine, foes);
    this.engineers(mine, foes);
    this.commands(mine, foes);
    this.groups(mine, foes);
    this.support(mine, foes);
  };

  AI.prototype.buy = function (mine) {
    const S = this.S, s = this.side, av = S.avail[s], cnt = {}, n = mine.length;
    for (const u of mine) cnt[u.type] = (cnt[u.type] || 0) + 1;
    const c = t => cnt[t] || 0, has = t => av[t] > 0;
    if (!this.next || !has(this.next)) {
      let t = null;
      if (c('cmd') < Math.min(7, 3 + Math.floor(S.t / 150)) && has('cmd')) t = 'cmd';
      else if (c('aa') < 1 + (this.airSeen ? 1 : 0) + Math.floor(n / 14) && n >= 5 && has('aa')) t = 'aa';
      else if (c('sup') < 1 + Math.floor(n / 18) && n >= 8 && has('sup')) t = 'sup';
      else if (c('med') < 1 + Math.floor(n / 12) && n >= 6 && has('med')) t = 'med';
      else if (c('mort') + c('how') + c('mlrs') < 2 + Math.floor(n / 9) && n >= 6 && (has('mort') || has('how') || has('mlrs'))) t = has('mort') && c('mort') <= c('how') ? 'mort' : has('how') && c('how') <= c('mlrs') * 2 ? 'how' : has('mlrs') ? 'mlrs' : has('mort') ? 'mort' : 'how';
      else if (c('rad') < 1 && n >= 10 && has('rad')) t = 'rad';
      else if (c('mcl') < 1 && n >= 12 && has('mcl')) t = 'mcl';
      else if (c('mnl') < 1 && n >= 16 && has('mnl')) t = 'mnl';
      else if (c('obs') < 1 && n >= 16 && has('obs')) t = 'obs';
      else if (c('tos') < 1 && n >= 16 && S.t > 150 && has('tos')) t = 'tos';
      else if (c('cram') < (n >= 22 ? 2 : 1) && n >= 12 && has('cram')) t = 'cram';
      else if (c('sam') < 1 && (this.airSeen || n >= 18) && has('sam')) t = 'sam';
      else if (c('abm') < 1 && (this.mslSeen || n >= 26) && has('abm')) t = 'abm';
      else if (c('mpd') < (this.airSeen ? 2 : 1) && n >= 9 && has('mpd')) t = 'mpd';
      else if (c('tbm') + c('cru') < 1 + Math.floor(n / 25) && n >= 15 && S.t > 120 && (has('tbm') || has('cru'))) t = has('tbm') && (c('tbm') <= c('cru') || !has('cru')) ? 'tbm' : 'cru';
      else if (has('irbm') && S.t > 360 && n >= 20 && S.pts[s] > S.defs[s].irbm.cost + 80) t = 'irbm';
      else {
        const wts = [['tank', 3], ['heavy', 1.4], ['ifv', 2], ['inf', 3], ['at', 1.2], ['apc', 1.4], ['lt', 1], ['atv', .8], ['snp', c('snp') < 3 ? .7 : 0], ['rec', c('rec') < 2 ? 1.5 : 0], ['heli', S.t > 150 ? .8 : 0]].filter(w => has(w[0]) && w[1] > 0);
        let tot = 0; for (const w of wts) tot += w[1];
        let r = Math.random() * tot; for (const w of wts) { r -= w[1]; if (r <= 0) { t = w[0]; break; } }
      }
      this.next = t;
    }
    if (this.next && S.pts[s] >= S.defs[s][this.next].cost) {
      // I rinforzi puntano al caposaldo più avanzato che si sta contendendo: entrano dal bordo più vicino.
      const fz = S.zones[this.zs[Math.min(this.zs.length - 1, Math.max(0, mine.filter(u => u.d.cmd).length - 1))]], a = Math.atan2(this.home.y - fz.y, this.home.x - fz.x);
      const t = this.next, rear = { how: 1500, mlrs: 1700, mort: 800, sup: 400, mcl: 350, mnl: 600, obs: 600, tos: 1300, eng: 500, dig: 500, brg: 650, rad: 2000, sam: 1500, abm: 2200, cram: 750, tbm: 2200, cru: 2200, irbm: 2400 }[t] || 500;
      G.buy(S, s, t, G.clamp(fz.x + Math.cos(a) * rear + (Math.random() - .5) * 300, 60, W - 60), G.clamp(fz.y + Math.sin(a) * rear + (Math.random() - .5) * 300, 60, H - 60));
      this.next = null;
    }
  };

  // Fanteria e mezzi: si scende a 900 m dal nemico visto o vicino alla meta; per una marcia lunga lontano dal nemico si risale.
  AI.prototype.mounts = function (mine, foes) {
    const S = this.S;
    for (const u of mine) {
      if (u.d.kind !== 'inf') continue;
      if (u.ride) { const near = foes.some(f => f.d.kind !== 'air' && Math.abs(f.x - u.x) < 900 && dist(f, u) < 900), e = u.path && u.path[u.path.length - 1], goal = e && Math.hypot(e.x - u.x, e.y - u.y) < 450; if (near || goal || S.t - u.lastHit < 3) G.orderDismount(S, [u]); }
      else if (!u.inb && !u.tr && !u.callT && u.path && u.path.length && u.rout <= 0) { const e = u.path[u.path.length - 1]; if (Math.hypot(e.x - u.x, e.y - u.y) > 1500 && !foes.some(f => dist(f, u) < 1600)) { const o = u.ord; G.orderMount(S, [u]); if (o) { G.order(S, [u], o.k === 'attack' ? 'attack' : 'move', e.x, e.y); } } }
    }
  };
  // Genio: l'escavatore costruisce un bunker in ogni caposaldo tenuto (fino a tre) e scava trincee davanti; il genio sgombero lavora da solo.
  AI.prototype.engineers = function (mine, foes) {
    const S = this.S, s = this.side;
    for (const u of mine) {
      if (u.rout > 0 || u.imm || u.dry || u.ret) continue;
      // Posamine e genio ostacoli: una fascia minata e un reticolato davanti al caposaldo più avanzato che si tiene, verso il nemico.
      if ((u.d.miner || u.d.layer) && !u.job && !u.path && S.t > 45) {
        const zi = this.zs.slice().reverse().find(i => S.zones[i].own === s && !(S.zones[i]['ob' + u.type])); if (zi === undefined || (u.d.miner ? u.mst < 20 : u.lay < 20)) continue;
        const z = S.zones[zi], a = Math.atan2(z.y - this.home.y, z.x - this.home.x), k = z.r + (u.d.miner ? 170 : 90), cx = z.x + Math.cos(a) * k, cy = z.y + Math.sin(a) * k, px = -Math.sin(a), py = Math.cos(a), L = u.d.miner ? 130 : 110;
        if (foes.some(f => Math.hypot(f.x - cx, f.y - cy) < 500)) continue;
        const pts = [{ x: cx - px * L, y: cy - py * L }, { x: cx, y: cy }, { x: cx + px * L, y: cy + py * L }]; z['ob' + u.type] = true;
        if (u.d.miner) G.orderMines(S, u, pts); else G.orderObstacle(S, u, pts, 'wire'); continue;
      }
      // Sminatore: va a ripulire le mine scoperte; altrimenti segue il fronte.
      if (u.d.mcl && !u.swp && !u.path) { let bm = null, bd = 2500; for (const [k, m] of S.mines) { if (m.side === s || !m.kn) continue; const c = S.map.center(k), dd = Math.hypot(c.x - u.x, c.y - u.y); if (dd < bd) { bd = dd; bm = c; } } if (bm) { G.orderSweep(S, u, bm.x, bm.y); continue; } }
      if (!u.d.digger || u.job || u.path) continue;
      if (S.trenches.some(t => t.col > .5 && t.side === s && Math.hypot(t.x - u.x, t.y - u.y) < 900) && G.orderFix(S, [u])) continue;
      const bks = S.blds.filter(b => b.bunker && !b.dead && b.side === s).length, works = S.works.filter(w => w.side === s && !w.done).length;
      let did = false;
      if (bks < 3 && !(bks >= 1 && works === 0 && Math.random() < .5)) for (const zi of this.zs) { const z = S.zones[zi]; if (z.own !== s || S.blds.some(b => b.bunker && !b.dead && Math.hypot(b.x - z.x, b.y - z.y) < z.r) || foes.some(f => dist(f, z) < 700)) continue;
        const hp = this.hold[zi]; for (let k = 0; k < 6 && !did; k++) { const x = hp.x + (Math.random() - .5) * 120, y = hp.y + (Math.random() - .5) * 120; if (!G.orderBunker(S, u, x, y)) did = true; } if (did) break; }
      if (!did && works < 2 && S.t > 60) {
        const zi = this.zs.find(i => S.zones[i].own === s && !S.trenches.some(t => t.lvl > 2 && Math.hypot(t.x - S.zones[i].x, t.y - S.zones[i].y) < S.zones[i].r + 80)); if (zi === undefined) continue;
        const z = S.zones[zi], a = Math.atan2(z.y - this.home.y, z.x - this.home.x), cx = z.x + Math.cos(a) * z.r * .6, cy = z.y + Math.sin(a) * z.r * .6, px = -Math.sin(a), py = Math.cos(a);
        G.orderDigTrench(S, u, [{ x: cx - px * 50, y: cy - py * 50 }, { x: cx + Math.cos(a) * 10, y: cy + Math.sin(a) * 10 }, { x: cx + px * 50, y: cy + py * 50 }]);
      }
    }
  };

  AI.prototype.commands = function (mine, foes) {
    const S = this.S, cmds = mine.filter(u => u.d.cmd).sort((a, b) => a.id - b.id);
    cmds.forEach((u, i) => {
      const zi = this.zs[Math.min(i, this.zs.length - 1)], z = S.zones[zi], hp = this.hold[zi];
      const threat = foes.filter(f => dist(f, z) < 340).length, guard = mine.filter(m => !m.d.cmd && m.d.w.length && dist(m, z) < 400).length;
      let tx = hp.x, ty = hp.y;
      if (threat > guard) { const a = Math.atan2(this.home.y - z.y, this.home.x - z.x); tx = G.clamp(z.x + Math.cos(a) * 420, 40, W - 40); ty = G.clamp(z.y + Math.sin(a) * 420, 40, H - 40); }
      // Già dentro il caposaldo, fermo e senza minacce: resta dov'è (muoversi ancora interromperebbe la conquista).
      if (threat <= guard && !u.path && dist(u, z) < z.r - 12) return;
      if (u.rout <= 0 && Math.hypot(u.x - tx, u.y - ty) > 45 && (!u.ord || Math.hypot(u.ord.x - tx, u.ord.y - ty) > 60)) G.order(S, [u], 'fast', tx, ty);
    });
  };

  AI.prototype.groups = function (mine, foes) {
    const S = this.S, s = this.side;
    if ((this.objT -= this.iv) > 0) return;
    this.objT = 10;
    const army = [];
    for (const u of mine) {
      if (u.d.cmd || u.d.stock || u.d.med || u.d.clr || u.ret || u.imm || u.dry || !u.d.w.length || u.d.w[0].ind || u.rout > 0 || u.cq || u.d.icpt && u.type !== 'mpd' || u.type === 'heli' && u.path && S.t - u.manT < 45) continue;
      if (u.type === 'heli' && (u.hp < 3 || (u.ai === 'rest' && u.hp < 6))) { u.ai = 'rest'; if (dist(u, this.home) > 150 && !u.path) G.order(S, [u], 'move', this.home.x, this.home.y); continue; }
      army.push(u);
    }
    const nc = mine.filter(u => u.d.cmd).length, zl = this.zs.slice(0, Math.min(S.zones.length, nc + 1));
    const obj = zl.map(zi => {
      const z = S.zones[zi], threat = foes.filter(f => dist(f, z) < 450).length, own = z.own === s;
      return { zi, z, need: own && !threat ? 2 : 3 + z.val + threat, got: [],
        pr: own ? (threat ? 3 : .5) * z.val : z.val * (z.own === 1 - s ? 2.2 : 1.6) / (1 + dist(z, this.home) / 1800) };
    }).sort((a, b) => b.pr - a.pr);
    if (!obj.length) return;
    const free = new Set(army);
    for (const o of obj) {
      const near = Array.from(free).sort((a, b) => dist(a, o.z) - dist(b, o.z));
      for (const u of near) { if (o.got.length >= o.need) break; o.got.push(u); free.delete(u); }
    }
    const top = obj.find(o => o.z.own !== s) || obj[0];
    for (const u of free) top.got.push(u);
    for (const o of obj) {
      const hp = this.hold[o.zi];
      const go = o.got.filter(u => dist(u, hp) > 170 && !(u.ai === o.zi && u.path) && !((u.inb || u.tr) && dist(u, o.z) < o.z.r + 60) && !(u.ord && (u.ord.k === 'enter' || u.ord.k === 'assault')));
      for (const u of go) u.ai = o.zi;
      if (go.length) G.order(S, go, 'attack', hp.x + (Math.random() - .5) * 80, hp.y + (Math.random() - .5) * 80);
    }
    // Assalto: un edificio tenuto da fanteria nemica, con almeno due squadre in forze a meno di 220 m, si prende d'assalto.
    const foot = army.filter(u => u.d.kind === 'inf' && !u.cq && !(u.ord && u.ord.k === 'assault'));
    for (const f of foes) {
      if (!f.inb || f.inb.cq || f.d.kind !== 'inf') continue;
      const near = foot.filter(u => u.type === 'inf' && u.hp > 5 && u.st < 2 && dist(u, f) < 320).sort((a, b) => dist(a, f) - dist(b, f)).slice(0, 3);
      if (near.length >= 2 && near.reduce((a, u) => a + u.hp, 0) > f.hp * 1.6) { G.orderEnter(S, near, f.inb.i, true); break; }
    }
    // La fanteria ferma vicino all'obiettivo occupa un edificio libero, meglio se alto; dove non ci sono case, scava.
    for (const u of army) {
      if (u.d.kind !== 'inf' || u.inb || u.path || u.mv || u.cq || (u.ord && (u.ord.k === 'enter' || u.ord.k === 'assault'))) continue;
      let best = null, bs = -1e9;
      // Una squadra controcarro su due preferisce la trincea al margine del paese: campo di tiro più libero.
      if (!(u.type === 'at' && u.id % 2 && G.canDig(S, u))) for (const b of S.blds) { if (b.dead || b.occ || (b.bunker && b.side !== u.side)) continue; const dx = u.x - b.x, dy = u.y - b.y; if (dx > 170 || dx < -170 || dy > 170 || dy < -170) continue; const d = Math.hypot(dx, dy); if (d > 170) continue; const sc = (b.bunker ? 100 : b.fl * 30) - d * .3; if (sc > bs) { bs = sc; best = b; } }
      if (best) G.orderEnter(S, [u], best.i);
      else if (!u.dig && !(u.tr && u.tr.lvl > 1) && S.t - u.lastHit > 6 && G.canDig(S, u)) G.orderDig(S, [u]);
    }
  };

  AI.prototype.support = function (mine, foes) {
    const S = this.S, s = this.side, ground = foes.filter(f => f.d.kind !== 'air');
    const nc = mine.filter(u => u.d.cmd).length, front = S.zones[this.zs[Math.min(this.zs.length - 1, Math.max(1, nc - 1))]], back = Math.atan2(this.home.y - front.y, this.home.x - front.x);
    const behind = d => ({ x: G.clamp(front.x + Math.cos(back) * d, 60, W - 60), y: G.clamp(front.y + Math.sin(back) * d, 60, H - 60) });
    for (const u of mine) {
      if (u.rout > 0) continue;
      if (u.d.depot || u.d.clr || u.d.digger || u.d.miner || u.d.layer || u.ret) continue;
      if (u.d.stock) {
        // Il giro dei rifornimenti lo fa supplyRun; senza nessuno da servire il camion aspetta dietro il fronte.
        if (u.sjob || u.supT) continue;
        const p = behind(260); if (dist(u, p) > 160 && !u.path) G.order(S, [u], 'fast', p.x, p.y);
        continue;
      }
      if (u.d.radar || (u.d.icpt && u.type !== 'mpd')) { this.station(u, ground, behind, u.type === 'cram' ? 750 : u.type === 'rad' ? 2000 : u.type === 'sam' ? 1500 : 2200); continue; }
      if (u.d.bridger) { // Pontieri: se il fiume taglia la strada verso un caposaldo non suo (i ponti sono caduti), ne gettano uno sul tragitto
        if (u.job || u.path || u.pont < 40 || (u.brT && S.t - u.brT < 25)) continue; u.brT = S.t;
        const M = S.map, cp = M.comp.veh, cu = cp[M.near(u.x, u.y, 'veh')]; let tz = null, td = 1e9;
        for (const z of S.zones) { if (z.own === s) continue; if (cp[M.near(z.x, z.y, 'veh')] === cu) continue; const d = dist(z, u); if (d < td) { td = d; tz = z; } }
        if (!tz) continue; const n = Math.ceil(td / 8); let done = false;
        for (let i = 1; i < n && !done; i++) { const x = u.x + (tz.x - u.x) * i / n, y = u.y + (tz.y - u.y) * i / n; if (G.terrAt(M, x, y) !== 3) continue; done = true; for (const [ox, oy] of [[0, 0], [0, 60], [0, -60], [0, 140], [0, -140], [60, 0], [-60, 0]]) if (!G.orderBridge(S, u, x + ox, y + oy)) break; }
        continue;
      }
      if (u.d.med) {
        // Vanno dove ci sono feriti da raccogliere (a 150 m da loro, dal lato di casa), altrimenti restano dietro il fronte.
        if (u.teams && u.teams.length) continue;
        let near = null, bd = 3000; for (const q of S.wnd) { if (q.side !== s || q.team || q.st === 4) continue; const d = dist(q, u); if (d < bd) { bd = d; near = q; } }
        const p = near ? { x: G.clamp(near.x + Math.cos(back) * 120, 60, W - 60), y: G.clamp(near.y + Math.sin(back) * 120, 60, H - 60) } : behind(350);
        if (near ? bd > 230 : dist(u, p) > 200) { if (!u.path || (u.ord && Math.hypot(u.ord.x - p.x, u.ord.y - p.y) > 200)) G.order(S, [u], 'fast', p.x, p.y); }
        else if (u.path && near) G.stop([u]);
        continue;
      }
      const w = u.d.w[0]; if (!w || !w.ind || u.fire) continue;
      if (w.kind === 'bm' || w.kind === 'cm' || w.kind === 'hgv') { this.strategic(u, w, ground, behind); continue; }
      let best = null, bs = 0;
      if (u.ammo[0] > 0 && !u.mv) for (const f of ground) {
        const d = dist(f, u); if (d > w.r || d < w.min) continue;
        let sc = (f.mv ? .4 : 1) * f.d.cost / 60;
        for (const g of ground) if (g !== f && dist(g, f) < w.blast * 1.3) sc += .8;
        if (sc > bs) { bs = sc; best = f; }
      }
      // Controbatteria: un pezzo nemico che ha appena tirato è un bersaglio anche se non lo si vede.
      if (!best && u.ammo[0] > 0 && !u.mv && S.opts.diff > 0) for (const e of S.units) {
        if (!e.alive || e.side === s || e.spotted || !e.ghost || !e.ghost.arty || S.t - e.ghost.t > 18) continue;
        const d = dist(e.ghost, u); if (d <= w.r && d >= w.min) { best = e.ghost; bs = 2.5; break; }
      }
      if (best && (!w.salvo || bs >= 2.2)) { const soft = best.d && best.d.kind === 'inf' && !best.ride; G.orderFire(S, u, best.x, best.y, soft && w.kind === 'shell' && S.opts.diff > 0 && Math.random() < .25 ? 'inc' : false); continue; }
      if (!u.path) { const p = behind(u.type === 'mort' ? 750 : 1400); if (dist(u, p) > 260) G.order(S, [u], 'fast', p.x, p.y); }
    }
    if (S.strikes[s] > 0 && S.strikeCd[s] <= 0 && S.pts[s] >= G.STRIKE_COST + 40) {
      let best = null, bs = 0;
      for (const f of ground) {
        let sc = 0; for (const g of ground) if (dist(g, f) < 90) sc += g.d.cost * (g.mv ? .5 : 1);
        if (sc > bs) { bs = sc; best = f; }
      }
      if (best && bs >= 150) G.callStrike(S, s, best.x, best.y, best.d.kind === 'inf' && !best.inb && Math.random() < .6 ? 'nap' : best.inb && best.inb.bunker ? 'bb' : Math.random() < .5 ? 'bomb' : 'rocket');
    }
  };

  // Missili balistici, da crociera e strategici: solo su bersagli che li valgono. Un gruppo di mezzi fermi, una postazione
  // di artiglieria, radar o difesa aerea localizzata dal radar, un caposaldo affollato. La recluta è più parca.
  AI.prototype.strategic = function (u, w, ground, behind) {
    const S = this.S, s = this.side;
    if (u.ammo[0] <= 0 || u.mv) { if (!u.homeP || !u.path) this.station(u, ground, behind, 2200); return; }
    const R = w.mirv > 1 ? 420 : w.blast * 1.1, val = { abm: 2, sam: 1.6, rad: 1.6, tbm: 1.8, cru: 1.6, irbm: 2.5, how: 1.4, mlrs: 1.4, cmd: 1.3, heavy: 1.2 };
    let best = null, bs = 0;
    const cands = ground.slice(); for (const e of S.units) if (e.alive && e.side !== s && !e.spotted && e.ghost && e.ghost.rad && S.t - e.ghost.t < 40) cands.push(Object.assign({ gh: true }, e, e.ghost));
    for (const f of cands) {
      const d = dist(f, u); if (d > w.r || d < w.min) continue;
      let sc = 0; for (const g of ground) if (dist(g, f) < R) sc += g.d.cost * (g.mv ? .45 : 1) * (val[g.type] || 1);
      if (f.gh) sc += f.d.cost * (val[f.type] || 1);
      if (sc > bs) { bs = sc; best = f; }
    }
    const need = (w.kind === 'hgv' ? 480 : 220) * (S.opts.diff ? 1 : 1.6);
    if (best && bs >= need) G.orderFire(S, u, best.x, best.y, false);
    else this.station(u, ground, behind, 2200);
  };
  // Postazione fissa dietro il fronte per radar, difese aeree e lanciamissili: la si sceglie una volta e la si cambia solo se il fronte
  // si sposta molto. Chi viene colpito cambia posto di qualche centinaio di metri; chi ha mezzi o fanti nemici a meno di 1,1 km arretra.
  AI.prototype.station = function (u, ground, behind, d) {
    const S = this.S, b = behind(d);
    if (!u.homeP) { u.homeP = { x: b.x + (u.id % 5 - 2) * 110, y: G.clamp(b.y + (u.id % 3 - 1) * 160, 60, H - 60) }; G.order(S, [u], 'fast', u.homeP.x, u.homeP.y); return; }
    if (u.path) return;
    if (Math.hypot(u.homeP.x - b.x, u.homeP.y - b.y) > 1400) u.homeP = { x: b.x + (u.id % 5 - 2) * 110, y: G.clamp(b.y + (u.id % 3 - 1) * 160, 60, H - 60) };
    const near = ground.some(f => f.d.w.length && !f.d.w[0].ind && dist(f, u) < 1100);
    if ((S.t - u.lastHit < 4 || near) && S.t - (u.relT || -99) > 40) {
      u.relT = S.t; const a = Math.random() * 6.283, back = Math.atan2(this.home.y - u.y, this.home.x - u.x), k = near ? 600 : 380;
      u.homeP = { x: G.clamp(u.x + Math.cos(near ? back : a) * k, 60, W - 60), y: G.clamp(u.y + Math.sin(near ? back : a) * k, 60, H - 60) };
    }
    if (dist(u, u.homeP) > 120) G.order(S, [u], 'fast', u.homeP.x, u.homeP.y);
  };

  G.AI = AI;

/* ======================= il campo di battaglia ricavato dal mondo 3D =======================
   Il mondo di Filoguidato (rilievo, acqua, strade, boschi, palazzi) diventa la griglia di Caposaldo, una cella ogni 10 m:
   0 aperto, 1 bosco, 2 paese (cortili, giardini), 3 acqua, 4 strada, 5 ponte, 6 edificio. env porta le funzioni del mondo:
   ground(x, z) quota, water(x, z), forest(x, z) densità del bosco 0-1, blds [{x, z, w, d, h, floors, ref}], roads [{pts: [[x, z]...], w}],
   trees [[x, z]], X0/Z0 = angolo nord-ovest del campo nel mondo. */
G.buildFromWorld = function (env) {
  G.setSize(env.W, env.H);
  const gw = Math.round(W / C), gh = Math.round(H / C), n = gw * gh, X0 = env.X0, Z0 = env.Z0;
  const M = { gw, gh, terr: new Uint8Array(n), oh: new Uint8Array(n), hc: new Float32Array(n), vd: new Uint8Array(n), vh: new Uint8Array(n), buildings: [], zones: [], entries: [[], []], home: [], X0, Z0 };
  const idx = (x, y) => Math.min(gh - 1, Math.max(0, (y / C) | 0)) * gw + Math.min(gw - 1, Math.max(0, (x / C) | 0));
  M.idx = idx; M.center = (i) => ({ x: (i % gw + 0.5) * C, y: ((i / gw | 0) + 0.5) * C });
  M.near = function (x, y, kind) {
    const terr = this.terr, pc = G.PCOST[kind] || G.PCOST.inf, i = idx(x, y); if (pc[terr[i]]) return i;
    const cx = i % gw, cy = i / gw | 0;
    for (let r = 1; r < 110; r++) { let best = -1, bd = 1e9;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx += (dy === -r || dy === r) ? 1 : 2 * r) { const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= gw || Y >= gh) continue; const j = Y * gw + X; if (!pc[terr[j]]) continue; const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = j; } }
      if (best >= 0) return best; }
    return i;
  };
  M.toWorld = (x, y) => ({ x: X0 + x, z: Z0 + y }); M.toSim = (x, z) => ({ x: x - X0, y: z - Z0 });
  const terr = M.terr, oh = M.oh, hc = M.hc, wat = new Uint8Array(M.terr.length); // wat: dove sotto c'è acqua, anche quando sopra passa una strada
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const k = j * gw + i, x = X0 + (i + 0.5) * C, z = Z0 + (j + 0.5) * C; hc[k] = env.ground(x, z); if (env.water(x, z)) { terr[k] = 3; wat[k] = 1; } }
  // boschi: la densità del bosco del mondo, più gli alberi sparsi dove sono fitti (tre o più in un quadrato di 30 m)
  // vegetazione per la linea di vista: densità (0-255) e altezza delle chiome cella per cella; un albero isolato copre poco, un filare un po', un bosco tutto
  const tc = new Uint8Array(n), vd = M.vd, vh = M.vh, addV = (k, a, h) => { vd[k] = Math.min(255, vd[k] + a); if (h > vh[k]) vh[k] = h; };
  for (const t of env.trees) { const s = M.toSim(t[0], t[1]); if (s.x < 0 || s.y < 0 || s.x >= W || s.y >= H) continue; const k = idx(s.x, s.y), bush = t[2] === 'bush', h = bush ? 2.4 : Math.min(30, t[3] || 11);
    if (!bush && tc[k] < 250) tc[k]++; addV(k, bush ? 45 : 75, h); const cx = k % gw, cy = k / gw | 0;
    if (!bush) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = cx + a, Y = cy + b; if (X >= 0 && Y >= 0 && X < gw && Y < gh) addV(Y * gw + X, 15, h * 0.8); } }
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const k = j * gw + i; if (terr[k] === 3) continue; let c = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const I = i + a, J = j + b; if (I >= 0 && J >= 0 && I < gw && J < gh) c += tc[J * gw + I]; }
    const f = env.forest ? env.forest(X0 + (i + 0.5) * C, Z0 + (j + 0.5) * C) : 0; if (f >= 0.25) addV(k, Math.round(Math.min(255, f * 300)), 14); if (f >= 0.55 || c >= 3) { terr[k] = 1; oh[k] = f >= 0.55 ? 13 : 9; }
  }
  // strade e ponti
  const stamp = (x0, y0, x1, y1, rad, fn) => { const ex = x1 - x0, ey = y1 - y0, el = ex * ex + ey * ey || 1;
    const cx0 = Math.max(0, Math.floor((Math.min(x0, x1) - rad) / C)), cx1 = Math.min(gw - 1, Math.floor((Math.max(x0, x1) + rad) / C)), cy0 = Math.max(0, Math.floor((Math.min(y0, y1) - rad) / C)), cy1 = Math.min(gh - 1, Math.floor((Math.max(y0, y1) + rad) / C));
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) { const qx = (cx + 0.5) * C - x0, qy = (cy + 0.5) * C - y0, t = Math.max(0, Math.min(1, (qx * ex + qy * ey) / el)), dx = qx - ex * t, dy = qy - ey * t; const d2 = dx * dx + dy * dy; if (d2 <= rad * rad) fn(cy * gw + cx, d2); } };
  M.dirt = new Uint8Array(n); const asf = new Uint8Array(n);   // strade bianche: dove passa anche l'asfalto, vince l'asfalto
  // di ogni cella di strada si ricorda quale via le passa più vicino e in quale tratto: i mezzi seguiranno quella mezzeria, non i quadretti
  M.roads = []; M.rd = new Int32Array(n).fill(-1); const rdd = new Float32Array(n).fill(1e18);
  for (const r of env.roads) { const P = r.pts.map(([x, z]) => M.toSim(x, z)), ri = M.roads.length; if (P.length > 8000) continue; M.roads.push({ P, w: r.w || 8, dirt: !!r.dirt }); for (let i = 1; i < P.length; i++) stamp(P[i - 1].x, P[i - 1].y, P[i].x, P[i].y, Math.max(5.2, (r.w || 8) / 2), (k, d2) => { if (!r.dirt) { asf[k] = 1; M.dirt[k] = 0; } else if (!asf[k]) M.dirt[k] = 1; terr[k] = terr[k] === 3 || terr[k] === 5 ? (r.bridge === false ? terr[k] : 5) : 4; oh[k] = 0; vd[k] = Math.min(vd[k], 40); const dq = d2 + (r.dirt ? 9 : 0); if (dq < rdd[k]) { rdd[k] = dq; M.rd[k] = ri * 8192 + (i - 1); } }); }
  // ponti: l'impalcato è strada sopra l'acqua, una striscia di celle che si toccano di lato; di ogni cella si ricorda di quale ponte è, così chi ci passa resta sulla carreggiata
  M.brs = []; M.brAx = new Uint8Array(n);
  for (const b of env.bridges || []) { const a = M.toSim(b.ax, b.az), e = M.toSim(b.bx, b.bz), L = Math.hypot(e.x - a.x, e.y - a.y) || 1, id = M.brs.length + 1; if (id > 250) break;
    M.brs.push({ x: (a.x + e.x) / 2, y: (a.y + e.y) / 2, dx: (e.x - a.x) / L, dy: (e.y - a.y) / L, L, n: b.n || 1, lv: Math.max(1.2, Math.min(2.6, (b.road || 4.8) - 2.3)), li: Math.max(2, (b.walk || 6) - 1), ref: b.ref || null, down: [] });
    stamp(a.x, a.y, e.x, e.y, 7.6, (k) => { if (wat[k]) { terr[k] = 5; oh[k] = 0; M.brAx[k] = id; } }); }
  // edifici: la sagoma è un ostacolo alto quanto il palazzo; attorno, cortili e giardini (paese)
  let bi = 0;
  for (const b of env.blds) {
    const s = M.toSim(b.x, b.z); if (s.x < -b.w || s.y < -b.d || s.x > W + b.w || s.y > H + b.d) continue;
    const x0 = s.x - b.w / 2, x1 = s.x + b.w / 2, y0 = s.y - b.d / 2, y1 = s.y + b.d / 2, cells = [];
    for (let cy = Math.max(0, Math.floor(y0 / C)); cy <= Math.min(gh - 1, Math.floor(y1 / C)); cy++) for (let cx = Math.max(0, Math.floor(x0 / C)); cx <= Math.min(gw - 1, Math.floor(x1 / C)); cx++) {
      const qx = (cx + 0.5) * C, qy = (cy + 0.5) * C; if (qx < x0 - 2 || qx > x1 + 2 || qy < y0 - 2 || qy > y1 + 2) continue; const k = cy * gw + cx; if (terr[k] === 4 || terr[k] === 5) continue; cells.push(k); }
    if (!cells.length) { const k = idx(s.x, s.y); if (terr[k] !== 4 && terr[k] !== 5) cells.push(k); }
    if (!cells.length) continue;
    for (const k of cells) { terr[k] = 6; oh[k] = Math.min(250, Math.round(b.h)); vd[k] = 0; }
    if (b.w * b.d >= 40 && b.h >= 3) M.buildings.push({ i: bi++, x: s.x, y: s.y, w: b.w, h: b.d, a: 0, fl: Math.max(1, Math.min(40, b.floors || Math.round(b.h / 3.1))), tw: b.h > 30, cells, ref: b.ref, ht: b.h });
    for (let cy = Math.max(0, Math.floor((y0 - 12) / C)); cy <= Math.min(gh - 1, Math.floor((y1 + 12) / C)); cy++) for (let cx = Math.max(0, Math.floor((x0 - 12) / C)); cx <= Math.min(gw - 1, Math.floor((x1 + 12) / C)); cx++) { const k = cy * gw + cx; if (terr[k] === 0 || terr[k] === 1) { terr[k] = 2; oh[k] = 3; addV(k, 22, 4); } }
  }
  // isole raggiungibili, per mezzi e per fanteria (una corte chiusa, l'altra riva senza ponte)
  const comps = () => { M.comp = {};
  for (const kind of ['veh', 'inf']) { const pc = G.PCOST[kind], cp = new Int32Array(n), q = new Int32Array(n); let lab = 0;
    for (let s0 = 0; s0 < n; s0++) { if (cp[s0] || !pc[terr[s0]]) continue; lab++; let h = 0, t = 0; q[t++] = s0; cp[s0] = lab;
      while (h < t) { const c = q[h++], cx = c % gw, cy = c / gw | 0; for (let d = 0; d < 4; d++) { const X = cx + (d === 0 ? 1 : d === 1 ? -1 : 0), Y = cy + (d === 2 ? 1 : d === 3 ? -1 : 0); if (X < 0 || Y < 0 || X >= gw || Y >= gh) continue; const j = Y * gw + X; if (cp[j] || !pc[terr[j]]) continue; cp[j] = lab; q[t++] = j; } } }
    M.comp[kind] = cp; } };
  comps(); M.recomp = comps;
  // un fiume senza ponti che taglia il campo da un bordo all'altro: tre guadi, dove l'acqua è più stretta
  const cOf = (x, y) => M.comp.veh[M.near(x, y, 'veh')];
  if (cOf(W * 0.07, H / 2) !== cOf(W * 0.93, H / 2)) {
    for (const f of [0.22, 0.5, 0.78]) { let best = null, bl = 1e9;
      for (let dy = -40; dy <= 40; dy++) { const j = Math.round(f * gh) + dy; if (j < 2 || j >= gh - 2) continue; let run = 0, i0 = -1, i1 = -1; for (let i = 0; i < gw; i++) if (terr[j * gw + i] === 3) { if (i0 < 0) i0 = i; i1 = i; run++; } if (run && run < bl) { bl = run; best = { j, i0, i1 }; } }
      if (best) for (let j = best.j - 1; j <= best.j + 1; j++) for (let i = best.i0 - 1; i <= best.i1 + 1; i++) { const k = j * gw + i; if (terr[k] === 3) { terr[k] = 5; oh[k] = 0; } } }
    comps(); M.fords = true;
  }
  // la riva più grande raggiungibile dai mezzi è la terraferma principale: gli ingressi e i capisaldi stanno lì
  const size = new Map(); for (let k = 0; k < n; k++) { const c = M.comp.veh[k]; if (c) size.set(c, (size.get(c) || 0) + 1); }
  let mainC = 0, ms = 0; for (const [c, s] of size) if (s > ms) { ms = s; mainC = c; } M.mainC = mainC;
  const onMain = (x, y) => M.comp.veh[idx(x, y)] === mainC;
  const snap = (x, y, r = 400) => { // punto della terraferma principale più vicino, meglio se su strada
    let best = null, bd = 1e9; for (let dy = -r; dy <= r; dy += C * 2) for (let dx = -r; dx <= r; dx += C * 2) { const X = x + dx, Y = y + dy; if (X < 20 || Y < 20 || X > W - 20 || Y > H - 20) continue; const k = idx(X, Y); if (M.comp.veh[k] !== mainC) continue; const d = Math.hypot(dx, dy) - (terr[k] === 4 ? 120 : 0); if (d < bd) { bd = d; best = M.center(k); } }
    return best || { x, y };
  };
  // ingressi: tre per lato sul bordo (ovest per te, est per il nemico), su una strada se ce n'è una vicina
  for (let s = 0; s < 2; s++) for (const f of [0.2, 0.5, 0.8]) { const x = s ? W - 40 : 40; let best = null, bd = 1e9;
    for (let y = 40; y < H - 40; y += C) for (let dx = 0; dx <= 160; dx += C) { const X = s ? x - dx : x + dx, k = idx(X, y); if (terr[k] !== 4 || M.comp.veh[k] !== mainC) continue; const d = Math.abs(y - f * H) + dx; if (d < bd && d < H * 0.18) { bd = d; best = { x: X, y }; } }
    M.entries[s].push(best || snap(x, f * H, 300)); }
  for (let s = 0; s < 2; s++) M.home[s] = snap(s ? W * 0.93 : W * 0.07, H / 2, 600);
  // capisaldi: i paesi del campo (gruppi di case), poi punti scelti sulle alture e agli incroci dove i paesi mancano
  const cand = [], blk = new Map(), B = 450;
  for (const b of M.buildings) { const k = Math.floor(b.x / B) * 1000 + Math.floor(b.y / B); let a = blk.get(k); if (!a) blk.set(k, (a = [])); a.push(b); }
  for (const a of blk.values()) { if (a.length < 5) continue; let x = 0, y = 0; for (const b of a) { x += b.x; y += b.y; } x /= a.length; y /= a.length; if (x < W * 0.12 || x > W * 0.88 || y < 200 || y > H - 200) continue; if (!onMain(x, y) && !onMain(x + 30, y)) { const p = snap(x, y, 150); x = p.x; y = p.y; } cand.push({ x, y, town: a.length }); }
  const slots = [[0.3, 0.27], [0.3, 0.73], [0.5, 0.18], [0.5, 0.5], [0.5, 0.82], [0.7, 0.27], [0.7, 0.73]], used = new Set(), rnd = env.rnd || Math.random;
  const names = NAMES.slice(); for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [names[i], names[j]] = [names[j], names[i]]; }
  slots.forEach(([fx, fy], si) => {
    const tx = fx * W, ty = fy * H; let best = null, bs = -1e9;
    for (const c of cand) { if (used.has(c)) continue; const d = Math.hypot(c.x - tx, c.y - ty); if (d > Math.min(W, H) * 0.22) continue; if (M.zones.some((z) => Math.hypot(z.x - c.x, z.y - c.y) < 650)) continue; const sc = Math.min(30, c.town) * 12 - d * 0.5; if (sc > bs) { bs = sc; best = c; } }
    let p; if (best) { used.add(best); p = { x: best.x, y: best.y }; } else { // nessun paese: l'altura o l'incrocio più vicino
      let bh = -1e9; p = snap(tx, ty, 300); for (let dy = -350; dy <= 350; dy += 50) for (let dx = -350; dx <= 350; dx += 50) { const X = tx + dx, Y = ty + dy; if (X < 100 || Y < 100 || X > W - 100 || Y > H - 100 || !onMain(X, Y)) continue; const k = idx(X, Y); const sc = hc[k] * 1.5 + (terr[k] === 4 ? 25 : 0) - Math.hypot(dx, dy) * 0.08; if (sc > bh && !M.zones.some((z) => Math.hypot(z.x - X, z.y - Y) < 650)) { bh = sc; p = { x: X, y: Y }; } } }
    const mid = Math.abs(fx - 0.5) < 0.05, val = mid ? (fy === 0.5 ? 3 : 2) : 1;
    M.zones.push({ x: p.x, y: p.y, r: best ? 190 : 150, val, name: names[si % names.length], town: !!best });
  });
  return M;
};
