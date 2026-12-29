// Startbestand: Bereich → Gruppe → [Name, Hinweis]
const DATEN = {
  hl: {
    'Gang 3 (ungefähr)': [['Erdnusssauce', 'sonst Erdnussbutter']],
    'Gang 4 rechts': [
      ['Mala-Basis mit Pflanzenöl (清油)', 'großer Topf, vegetarisch, auf Hühnerpulver und Rinderextrakt prüfen'],
      ['Mala-Basis mit Rindertalg (牛油)', 'kleiner Topf, scharf'],
      ['Tomaten-Basis (番茄)', 'kleiner Topf, mild'],
      ['Sesampaste'],
      ['Crispy Chili Öl (老干妈)', 'Lao Ganma, Sorte ohne Fleisch'],
    ],
    'Gang 4 oder 5 (ungefähr)': [['Austernsauce']],
    'Gang 5': [['Schwarzer Essig', 'linke Seite, Chinkiang'], ['Sesamöl', 'rechte Seite']],
    'Gang 7 (Seite offen)': [['Reisnudeln', '400 g']],
    'Mittelgang': [['Sojasauce']],
    'Frische-Kühlschrank': [
      ['Fester Tofu', '300 g'],
      ['Seidentofu', '300 g'],
      ['Frittierte Tofuwürfel (豆腐泡)', '150 g'],
      ['Rice Cakes in Scheiben', '400 g, im Laden „Tteok“'],
      ['Chinakohl', '1 Stück'],
      ['Pak Choi', '4 Stück'],
      ['Enoki-Pilze', '300 g'],
      ['Koriander', '1 Bund'],
    ],
    'Tiefkühl 3': [['Rind, dünn geschnitten', '700–800 g']],
    'Tiefkühl 1': [['Dumplings mit Gemüse', '15 Stück'], ['Dumplings mit Fleisch', '15 Stück']],
    'Tiefkühltruhen, beim Gemüse': [['Lotuswurzel', '300 g, sonst nachfragen']],
  },
  ed: {
    'Gemüse und Pilze': [
      ['Zucchini', '2 Stück'],
      ['Broccoli', '1 Kopf, ca. 500 g'],
      ['Spinat', '200 g'],
      ['Champignons', '250 g'],
    ],
    'Für die Dips': [['Frühlingszwiebeln', '2 Bund'], ['Knoblauch', '1 Knolle'], ['Ingwer', '1 Stück']],
    'Für den großen Topf': [['Gemüsebrühe', 'falls keine da ist']],
  },
  zu: {
    'Vorher prüfen, was schon da ist': [
      ['Schöpfkellen', '3 Stück, je Brühe eine'],
      ['Kleine Siebkellen', '6 Stück'],
      ['Zangen', '2 Stück, für rohes Fleisch und Fleisch-Dumplings'],
      ['Essstäbchen', 'für 6 Personen'],
      ['Dip-Schälchen', 'für 6 Personen'],
      ['Kochplatten', 'für beide Töpfe'],
      ['Kühltasche', 'für den Einkauf'],
    ],
  },
};

export const BEREICHE = Object.keys(DATEN);

export const STARTBESTAND = Object.entries(DATEN).flatMap(([bereich, gruppen]) =>
  Object.entries(gruppen).flatMap(([gruppe, artikel]) =>
    artikel.map(([name, hinweis = '']) => ({ bereich, gruppe, name, hinweis }))),
).map((a, i) => ({ id: `start-${i}`, pos: i, ...a }));
