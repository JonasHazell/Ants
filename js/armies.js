export const TYPES = {
  inf: { label: 'Infanteri', cost: 10, men: 600, figs: 120, files: 30, gapX: 3.3, gapZ: 3.6, speed: 1.45, charge: 2.6, range: 115, reload: 22, melee: 1, sight: 1500, info: '600 man med musköt, pik och värja. Håller linjen och kan gräva ner sig.' },
  cav: { label: 'Kavalleri', cost: 12, men: 250, figs: 60, files: 20, gapX: 5.0, gapZ: 8.5, speed: 3.2, charge: 8.5, range: 0, reload: 0, melee: 3.3, sight: 1800, info: '250 ryttare. Snabba och förödande mot flanker, svaga i skog och mot skansar.' },
  art: { label: 'Artilleri', cost: 14, men: 90, figs: 30, files: 6, gapX: 15, gapZ: 5, speed: 1.15, charge: 1.15, range: 1000, reload: 34, melee: 0.6, sight: 1700, info: '6 kanoner, räckvidd 1 000 m. Behöver fri sikt och skydd av andra förband.' },
};
export const STANCES = {
  stand: { label: 'Stå och skjut', info: 'Stannar när fienden är inom skotthåll och skjuter tills den är borta.' },
  charge: { label: 'Gå på!', info: 'Går till anfall med blanka vapen så snart fienden kommer nära.' },
  avoid: { label: 'Fortsätt marschen', info: 'Stannar inte för fienden. Skjuter bara när förbandet står stilla.' },
};

const reg = s => s.split('|').map(x => { const [name, bg, fg] = x.split(','); return { name, bg, fg }; });
export const NATIONS = {
  sverige: {
    label: 'Sverige', adj: 'svenska', plural: 'Svenskarna', main: '#1d4f9c', accent: '#f4c430',
    coat: 0x2356a8, cuff: 0xf0c02c, legs: 0xe3bd55, hat: 0x17171a, horse: [0x5a3a22, 0x2c211b, 0x7a5230],
    mod: { fire: 1, melee: 1.15, morale: 1.04, art: 0.95, cavm: 1.04, men: 1 }, traits: 'Starka i närstrid, hög moral',
    inf: reg('Livgardet,#f3f0e4,#d9a514|Upplands regemente,#b3222b,#f4c430|Dalregementet,#1d4f9c,#f4c430|Södermanlands regemente,#f4c430,#23211f|Östgöta regemente,#b3222b,#f3f0e4|Närke-Värmlands regemente,#a8242c,#f4c430|Västmanlands regemente,#2f7a45,#f3f0e4|Kalmar regemente,#b3222b,#f4c430|Jönköpings regemente,#c4302f,#f4c430|Skaraborgs regemente,#23211f,#f4c430|Hälsinge regemente,#2a63b0,#f4c430|Kronobergs regemente,#f4c430,#b3222b|Västerbottens regemente,#1d4f9c,#f3f0e4|Björneborgs regemente,#c8372f,#f3f0e4'),
    cav: reg('Livregementet till häst,#f3f0e4,#d9a514|Östgöta kavalleri,#b3222b,#f4c430|Smålands kavalleri,#f4c430,#b3222b|Norra skånska kavalleriet,#f4c430,#b3222b|Södra skånska kavalleriet,#b3222b,#f4c430|Nylands kavalleri,#1d4f9c,#f3f0e4|Livdragonerna,#1d4f9c,#f4c430|Västgöta kavalleri,#23211f,#f4c430'),
    art: reg('Cronstedts batteri,#1d4f9c,#f4c430|Bünows batteri,#1d4f9c,#f4c430|Sjöblads batteri,#1d4f9c,#f4c430|Ehrenschantz batteri,#1d4f9c,#f4c430|Appelmans batteri,#1d4f9c,#f4c430'),
  },
  ryssland: {
    label: 'Ryssland', adj: 'ryska', plural: 'Ryssarna', main: '#2e6b3a', accent: '#c43a2c',
    coat: 0x2f6e3c, cuff: 0xc23428, legs: 0xb23a2e, hat: 0x17171a, horse: [0x4a3020, 0x241c18, 0x8a6a48],
    mod: { fire: 1, melee: 1, morale: 1, art: 1.15, cavm: 0.98, men: 1.12 }, traits: 'Större förband, starkt artilleri',
    inf: reg('Preobrazjenskij,#f3f0e4,#23211f|Semjonovskij,#2a63b0,#f3f0e4|Ingermanlandskij,#23211f,#d9a514|Astrachanskij,#2f7a45,#f4c430|Butyrskij,#b3222b,#f3f0e4|Novgorodskij,#c43a2c,#f4c430|Pskovskij,#2e6b3a,#f3f0e4|Kievskij,#2a63b0,#f4c430|Moskovskij,#b3222b,#f4c430|Narvskij,#23211f,#f3f0e4|Smolenskij,#f3f0e4,#b3222b|Vologodskij,#2e6b3a,#f4c430|Tobolskij,#23211f,#f4c430|Sibirskij,#2f7a45,#f3f0e4'),
    cav: reg('Mensjikovs dragoner,#b3222b,#f4c430|Vladimirskij dragoner,#2e6b3a,#f4c430|Nizjegorodskij dragoner,#2a63b0,#f3f0e4|Vjatskij dragoner,#c43a2c,#f3f0e4|Tverskoj dragoner,#23211f,#f4c430|Permskij dragoner,#2e6b3a,#f3f0e4|Kargopolskij dragoner,#f3f0e4,#2e6b3a|Don-kosacker,#b3222b,#f3f0e4'),
    art: reg('Bruces batteri,#c43a2c,#f4c430|Bombardjärkompaniet,#23211f,#f4c430|Novgorods batteri,#c43a2c,#f3f0e4|Pskovs batteri,#c43a2c,#f3f0e4|Moskvas batteri,#c43a2c,#f4c430'),
  },
  danmark: {
    label: 'Danmark', adj: 'danska', plural: 'Danskarna', main: '#a8232f', accent: '#f2efe6',
    coat: 0xa9252f, cuff: 0x2c5f94, legs: 0xd8d2bf, hat: 0x17171a, horse: [0x5a3a22, 0x33261e, 0x8a5a34],
    mod: { fire: 1.14, melee: 1, morale: 1.02, art: 1.02, cavm: 1.02, men: 1.03 }, traits: 'Snabb och träffsäker eldgivning',
    inf: reg('Kongens Livgarde,#f4c430,#a8232f|Grenaderkorpset,#a8232f,#f3f0e4|Prins Christians regiment,#2f7a45,#f3f0e4|Prins Carls regiment,#2a63b0,#f3f0e4|Prins Georgs regiment,#a8232f,#f4c430|Sjællandske regiment,#f3f0e4,#a8232f|Jyske regiment,#23211f,#f3f0e4|Fynske regiment,#2f7a45,#f4c430|Oldenborgske regiment,#a8232f,#f3f0e4|Marineregimentet,#2a63b0,#f4c430|Dronningens regiment,#f3f0e4,#2a63b0|Aalborgs regiment,#f4c430,#23211f|Trondhjems regiment,#a8232f,#f3f0e4|Akershus regiment,#2f7a45,#f3f0e4'),
    cav: reg('Livgarden til Hest,#f4c430,#a8232f|1. sjællandske rytteri,#a8232f,#f3f0e4|2. jyske rytteri,#f3f0e4,#a8232f|Holstenske rytteri,#a8232f,#f3f0e4|Fynske rytteri,#2f7a45,#f3f0e4|Livregiment Dragoner,#a8232f,#f4c430|Rodstens rytteri,#23211f,#f4c430|Juels dragoner,#2a63b0,#f3f0e4'),
    art: reg('Københavns batteri,#a8232f,#f3f0e4|Glückstadts batteri,#a8232f,#f3f0e4|Kronborgs batteri,#a8232f,#f3f0e4|Rendsborgs batteri,#a8232f,#f3f0e4|Fredericias batteri,#a8232f,#f3f0e4'),
  },
  sachsen: {
    label: 'Sachsen', adj: 'sachsiska', plural: 'Sachsarna', main: '#b84a34', accent: '#f0e6c8',
    coat: 0xc14a35, cuff: 0xf0ead8, legs: 0xf0ead8, hat: 0x17171a, horse: [0x33261e, 0x6a4527, 0x1f1916],
    mod: { fire: 1.06, melee: 0.98, morale: 0.98, art: 1.05, cavm: 1.18, men: 1.03 }, traits: 'Tungt och starkt kavalleri',
    inf: reg('Polska gardet,#f3f0e4,#b84a34|Sachsiska gardet,#f4c430,#23211f|Kurprinz,#b84a34,#f3f0e4|Königin,#2a63b0,#f3f0e4|Beichlingen,#f4c430,#b84a34|Steinau,#23211f,#f4c430|Pistoris,#2f7a45,#f3f0e4|Görtz,#b84a34,#f4c430|Venediger,#2a63b0,#f4c430|Sacken,#f3f0e4,#23211f|Reuss,#23211f,#f3f0e4|Fürstenberg,#2a63b0,#f3f0e4|Ogilvy,#2f7a45,#f4c430|Wolfersdorff,#b84a34,#f3f0e4'),
    cav: reg('Garde du Corps,#f4c430,#23211f|Chevalier-gardet,#f3f0e4,#b84a34|Leib-kyrassiärer,#23211f,#f4c430|Eichstädt kyrassiärer,#b84a34,#f3f0e4|Jordan kyrassiärer,#2a63b0,#f4c430|Goltz dragoner,#2f7a45,#f3f0e4|Milkau dragoner,#b84a34,#f4c430|Königin kyrassiärer,#2a63b0,#f3f0e4'),
    art: reg('Dresdens batteri,#23211f,#f4c430|Leipzigs batteri,#23211f,#f4c430|Königsteins batteri,#23211f,#f4c430|Wittenbergs batteri,#23211f,#f4c430|Meissens batteri,#23211f,#f4c430'),
  },
};
export const BUDGETS = { 90: 'Kår', 150: 'Armé', 230: 'Stor armé' };

let uid = 1;
export function newUnit(army, type, x, z) {
  const N = NATIONS[army.nation], used = new Set(army.units.map(u => u.name));
  let r = N[type].find(n => !used.has(n.name)), n = 2;
  while (!r) { const c = N[type][(army.units.length + n) % N[type].length], name = `${c.name} ${n}:a`; if (!used.has(name)) r = { ...c, name }; n++; }
  return {
    id: uid++, type, name: r.name, bg: r.bg, fg: r.fg, x, z, facing: army.side === 0 ? -Math.PI / 2 : Math.PI / 2,
    stance: type === 'art' ? 'stand' : type === 'cav' || army.nation === 'sverige' ? 'charge' : 'stand', steps: [], triggers: [],
  };
}
export const newArmy = (side, nation, budget) => ({ side, nation, budget, units: [] });
export const spent = a => a.units.reduce((s, u) => s + TYPES[u.type].cost, 0);
export const canAfford = (a, type) => spent(a) + TYPES[type].cost <= a.budget;
