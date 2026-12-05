/**
 * pH & Buffer Lab — Guide Contestuali Puntuali per Ogni Area (?)
 * Spiega in modo chiaro e completo cosa contiene ciascuna area, ogni singola voce,
 * parametro, unità di misura e grandezza chimico-fisica.
 */
(function (root) {
  'use strict';

  const AREA_HELP = {
    calculator: {
      id: 'calculator',
      badge: 'Area 1 · Teal',
      colorVar: 'var(--area-calc)',
      softVar: 'var(--area-calc-soft)',
      borderVar: 'var(--area-calc-border)',
      title: 'Guida al Calcolatore pH',
      overview: 'Determina il pH esatto di qualsiasi soluzione acquosa (singolo acido/base forte o debole, sale idrolizzabile, tampone o miscela multi-componente) risolvendo il bilancio di carica completo, inclusa l’autoionizzazione dell’acqua Kw(T).',
      sections: [
        {
          heading: 'Colonna Sinistra — Composizione della Soluzione',
          items: [
            { term: 'Esempi rapidi', desc: 'Carica subito soluzioni tipiche di laboratorio (tampone acetato, PBS, ammoniacale, miscela CH₃COOH + NaOH, acido citrico triprotico, idrolisi NH₄Cl, borace) per esplorare il funzionamento.' },
            { term: 'Volume finale (mL / L)', desc: 'Volume complessivo della soluzione finale (es. matraccio tarato). Serve per convertire masse pesate (g) o aliquote liquide (mL) in molarità effettive.' },
            { term: 'Somma volumi mL', desc: 'Se spuntato e inserisci volumi in mL di soluzioni madre, il volume finale diventa automaticamente la somma dei volumi aggiunti (es. 25 mL + 15 mL = 40 mL, senza diluizione ulteriore).' },
            { term: 'Barra di ricerca reagenti', desc: 'Cerca tra oltre 70 reagenti (+ quelli personalizzati) per nome, formula o categoria. Mostra subito in anteprima pKa/Ka o pKb/Kb e massa molare (PM).' },
            { term: 'Unità per ogni reagente', desc: 'M (mol/L) o mM = concentrazione finale diretta; g = massa pesata nel volume finale (con Purezza %); mL madre (M) = aliquota da soluzione stock a molarità nota; mL conc. (%) = liquido commerciale con titolo % p/p e densità d (g/mL), di cui calcola la molarità equivalente.' },
            { term: 'Valore "→ ... M" a destra', desc: 'Indica la concentrazione analitica reale (mol/L) che quel reagente raggiunge nella soluzione finale dopo l’eventuale diluizione.' }
          ]
        },
        {
          heading: 'Colonna Destra — Scheda Risultati pH',
          items: [
            { term: 'Beuta cromatica live & pH', desc: 'Valore esatto del pH (scala 0–14) con colore sincronizzato tipo indicatore universale (rosso = acido forte, ambra = acido debole, smeraldo = neutro, blu/viola = basico).' },
            { term: 'Salva soluzione', desc: 'Archivia la composizione corrente nel pannello "Ricette" in alto a destra per ricaricarla in futuro con 1 clic.' },
            { term: 'pOH e [OH⁻]', desc: 'pOH = pKw(T) − pH (a 25 °C pKw = 14.00); [OH⁻] è la concentrazione molare degli ioni idrossido.' },
            { term: 'Conc. [H⁺] (e aH⁺)', desc: 'Concentrazione degli ioni idronio H₃O⁺ in mol/L. Con Davies attivo mostra anche l’attività aH⁺ = 10^(−pH), da cui il pH elettrometrico.' },
            { term: 'Capacità Tampone β', desc: 'Espresso in mol/(L·pH): misura quante moli/L di acido o base forte occorrono per variare il pH di 1 unità. Più β è alto, più la soluzione resiste alle variazioni di pH.' },
            { term: 'Forza Ionica I e γ₁', desc: 'I = ½ Σ cᵢ·zᵢ² (mol/L): misura la concentrazione elettrica totale di tutti gli ioni in soluzione. γ₁ è il coefficiente di attività per ioni monovalenti (1.000 nel modello ideale; < 1 con Davies attivo).' },
            { term: 'Banner Tampone (Henderson-Hasselbalch)', desc: 'Compare automaticamente quando è presente una coppia coniugata attiva, indicando il pKa effettivo, il rapporto [Base]/[Acido] e se il pH rientra nella zona tampone ottimale (pKa ± 1).' }
          ]
        },
        {
          heading: 'Pannello Analitico (4 Schede)',
          items: [
            { term: 'Specie all’Equilibrio', desc: 'Elenca tutte le forme protonate/deprotonate presenti in soluzione con frazione percentuale α (%) e concentrazione molare esatta all’equilibrio.' },
            { term: 'Curva di Titolazione & β (+ CSV)', desc: 'Simula l’aggiunta di HCl (lato sinistro, valori negativi) o NaOH (lato destro, valori positivi) alla soluzione attuale. I picchi della curva arancione β evidenziano le zone di massima efficacia tampone. "Esporta CSV" scarica i dati per Excel.' },
            { term: 'Diagramma α (pH 0–14)', desc: 'Mostra come variano le percentuali di tutte le specie di un acido/base al variare del pH. I punti di incrocio corrispondono esattamente ai pKa; le bande ombreggiate indicano le zone tampone pKa ± 1.' },
            { term: 'Correzione pH (± mL)', desc: 'Dato un nuovo pH target e un titolante forte (NaOH, KOH, HCl, HNO₃ a molarità nota), calcola il volume esatto (inclusa la diluizione) da aggiungere. "Applica alla soluzione" aggiorna subito la miscela.' }
          ]
        }
      ]
    },

    designer: {
      id: 'designer',
      badge: 'Area 2 · Blu',
      colorVar: 'var(--area-design)',
      softVar: 'var(--area-design-soft)',
      borderVar: 'var(--area-design-border)',
      title: 'Guida a Progetta Tampone',
      overview: 'Risolve il problema inverso: partendo dal pH target desiderato, dal volume e dalla concentrazione totale, suggerisce i sistemi tampone più efficaci e calcola esattamente i grammi di sali/solidi e/o i mL di soluzioni da mescolare.',
      sections: [
        {
          heading: 'Parametri del Tampone',
          items: [
            { term: 'pH Desiderato (Target)', desc: 'Valore di pH a cui vuoi tamponare la soluzione (impostabile via slider, tastiera o pulsanti rapidi come 4.76, 7.00, 7.40, 9.25).' },
            { term: 'Volume Finale (mL / L)', desc: 'Volume finale del tampone che intendi preparare nel matraccio tarato.' },
            { term: 'Concentrazione Totale (M / mM)', desc: 'Concentrazione analitica complessiva della specie tampone (Ctot = somma di forma acida e forma basica). Valori tipici da laboratorio: 10–200 mM (0.01–0.2 M).' },
            { term: 'Regola Forza Ionica target (NaCl / KCl)', desc: 'Switch opzionale: permette di fissare una forza ionica finale precisa (es. I = 0.150 M per tamponi fisiologici/HPLC). Il software calcola la differenza rispetto alla forza ionica intrinseca del tampone e indica i grammi esatti di NaCl o KCl da aggiungere.' }
          ]
        },
        {
          heading: 'Sistemi Suggeriti, Via di Preparazione & Reagenti',
          items: [
            { term: 'Sistemi Tampone Suggeriti (32 sistemi)', desc: 'Ordinati automaticamente per vicinanza del pKa al pH target. Badge "Ottimale" = |pH − pKa| ≤ 0.5 (massima capacità β); "Valido" = entro ±1.0; "Fuori range" = oltre ±1.0 (tampone debole).' },
            { term: 'Coppia coniugata', desc: 'Prepara il tampone mescolando direttamente forma acida + forma basica/sale coniugato (es. CH₃COOH + CH₃COONa oppure NaH₂PO₄ + Na₂HPO₄). Permette di scegliere anche sali idrati (monoidrato, diidrato, eptaidrato) o potassici.' },
            { term: 'Acido + Base forte', desc: 'Parte dalla sola forma acida (es. acido citrico o HEPES acido libero) e calcola quanto NaOH/KOH aggiungere per generare in situ la forma basica fino al pH target.' },
            { term: 'Base + Acido forte', desc: 'Parte dalla sola forma basica (es. Tris base o NH₃) e calcola quanto HCl/HNO₃ aggiungere per protonarla parzialmente fino al pH target.' },
            { term: 'Solido (g) / Conc. (%) / Madre (M)', desc: 'Per ciascun reagente A e B puoi scegliere se pesarlo come solido (impostando Purezza %), prelevarlo da un liquido commerciale concentrato (% p/p + densità) o diluirlo da una soluzione madre a molarità nota (M).' }
          ]
        },
        {
          heading: 'Ricetta, Stabilità & Protocollo Operativo',
          items: [
            { term: 'Schede Ingredienti (A, B, Sale I, H₂O)', desc: 'Riportano le quantità operative esatte (g/mg o mL), le concentrazioni risultanti e l’acqua stimata per portare a volume (segnalando subito eventuali overflow se le soluzioni madre sono troppo diluite).' },
            { term: 'pH Verificato, pKa,eff, β, I', desc: 'Il software reinserisce automaticamente la ricetta nel risolutore esatto di bilancio di carica per confermare che il pH ottenuto coincida con il target (anche con Davies attivo e per poliprotici).' },
            { term: 'Stabilità & Diagnostica Tampone', desc: 'Simula automaticamente: (1) variazione di pH se diluisci il tampone 1:2 o 1:10; (2) pH reale a 4 °C (frigo), 20 °C, 25 °C e 37 °C; (3) quanti mL di HCl 1 M o NaOH 1 M servono per spostare il pH di ±0.5.' },
            { term: 'Azioni (Salva / Simula / Copia / Stampa PDF)', desc: '"Salva" archivia la ricetta; "Simula in Calcolatore" la trasferisce nell’Area 1 (Teal) per testare aggiunte; "Copia" copia il testo formattato; "Stampa / PDF" produce una scheda SOP pronta per il quaderno di laboratorio.' }
          ]
        }
      ]
    },

    hh: {
      id: 'hh',
      badge: 'Area 3 · Viola',
      colorVar: 'var(--area-hh)',
      softVar: 'var(--area-hh-soft)',
      borderVar: 'var(--area-hh-border)',
      title: 'Guida a Henderson-Hasselbalch',
      overview: 'Applica in modo esplicito l’equazione di Henderson-Hasselbalch per determinare, data una molecola (es. Acido Lattico / Lattato) e un valore di pH, esattamente quanta forma acida (indissociata) e quanta forma salificata (base coniugata) sono presenti in termini di percentuale, concentrazione e rapporto.',
      sections: [
        {
          heading: 'Impostazione Molecola & Modalità',
          items: [
            { term: 'Da pH → Forme & Rapporto', desc: 'Modalità diretta: inserisci il pH e la concentrazione totale della molecola per ottenere subito %, concentrazioni [HA] e [A⁻], moli e rapporto [Salificata]/[Acida].' },
            { term: 'Da Concentrazioni → pH', desc: 'Modalità inversa: inserisci le concentrazioni (o il rapporto numerico) della forma acida e della forma salificata per calcolare il pH risultante con Henderson-Hasselbalch.' },
            { term: 'Molecola / Sistema Acido-Base', desc: 'Scegli tra tutte le 32 famiglie del database (pre-impostato su Acido Lattico / Lattato, pKa = 3.86) oppure seleziona "Molecola personalizzata" per digitare qualsiasi pKa libero.' },
            { term: 'Equilibrio pKa (per poliprotici)', desc: 'Per acidi con più protoni (es. Citrico, Fosforico, Malico), consente di scegliere quale equilibrio (pKa₁, pKa₂, pKa₃) evidenziare nell’equazione, oppure lasciarlo su "Automatico" (pKa più vicino al pH).' },
            { term: 'Pulsanti rapidi pKa ± 1 / ± 2', desc: 'Spostano istantaneamente il pH su punti chiave: a pH = pKa si ha 50%/50% (rapporto 1:1); a pKa + 1 si ha 90.9% salificata (10:1); a pKa − 1 si ha 90.9% acida (1:10).' },
            { term: 'Concentrazione Totale & Volume', desc: 'Ctot è la somma delle concentrazioni di tutte le forme della molecola; il Volume permette di calcolare anche le millimoli (mmol) e i grammi equivalenti.' }
          ]
        },
        {
          heading: 'Lettura dell’Equazione e dei Risultati',
          items: [
            { term: 'Equazione & Svolgimento Numerico', desc: 'Mostra pH = pKa + log₁₀([Salificata]/[Acida]) e la forma invertita [Salificata]/[Acida] = 10^(pH − pKa) con i tuoi numeri reali sostituiti passo-passo.' },
            { term: 'Barra Proporzionale 100%', desc: 'Visualizza a colpo d’occhio la quota di Forma Acida (in verde Teal) rispetto alla Forma Salificata (in Viola). Nei sistemi poliprotici mostra tutte le specie coesistenti.' },
            { term: 'Forma Acida (Indissociata)', desc: 'Quota molecolare protonata (es. HLac — Acido lattico): riporta %, concentrazione (M/mM), moli (mmol) e grammi equivalenti nel volume scelto.' },
            { term: 'Forma Salificata (Base Coniugata)', desc: 'Quota deprotonata/ionizzata (es. Lac⁻ — ione lattato / sale sodico): riporta %, concentrazione (M/mM), moli (mmol) e grammi equivalenti del sale.' },
            { term: 'Rapporti Molari & Capacità β', desc: 'Mostra sia il rapporto [Salificata]/[Acida] (decimale e proporzione X : 1), sia l’inverso [Acida]/[Salificata], insieme alla capacità tamponante β a quel pH.' },
            { term: 'Progetta Tampone con questi dati →', desc: 'Invia molecola, pH, concentrazione e volume direttamente nell’Area 2 (Blu) per generare la ricetta operativa completa di pesate e protocollo.' }
          ]
        }
      ]
    },

    database: {
      id: 'database',
      badge: 'Area 4 · Ambra',
      colorVar: 'var(--area-db)',
      softVar: 'var(--area-db-soft)',
      borderVar: 'var(--area-db-border)',
      title: 'Guida al Database Ka / Kb',
      overview: 'Catalogo centrale unico del software: raccoglie oltre 70 reagenti di laboratorio con le loro costanti termodinamiche a 25 °C e consente di creare e salvare sul tuo PC nuovi reagenti personalizzati.',
      sections: [
        {
          heading: 'Consultazione della Tabella',
          items: [
            { term: 'Ricerca & Filtro Categorie', desc: 'Filtra per nome, formula, famiglia o categoria chimica (Acidi forti/deboli, Basi forti/deboli, Sali, Tamponi biologici, Sali neutri).' },
            { term: 'PM (g/mol)', desc: 'Massa molare esatta (inclusa l’eventuale acqua di cristallizzazione per i sali idrati, es. Na₂HPO₄·7H₂O o CH₃COONa·3H₂O).' },
            { term: 'pKa / Ka (25 °C)', desc: 'Costante di dissociazione acida (Ka = 10^(−pKa)). Un pKa più basso indica un acido più forte. Per acidi poliprotici sono elencati tutti i valori (pKa₁, pKa₂, pKa₃…).' },
            { term: 'pKb / Kb (25 °C)', desc: 'Costante di dissociazione basica della forma coniugata (pKb = 14 − pKa a 25 °C). Utile soprattutto per basi deboli come NH₃, Tris, Piridina, Imidazolo e Metilammina.' },
            { term: 'Stato / Conc.', desc: 'Indica se il reagente è normalmente un solido (con purezza tipica %) o un liquido concentrato commerciale (con % p/p e densità d in g/mL).' },
            { term: 'Pulsante "+ Calcolatore"', desc: 'Aggiunge immediatamente quel reagente alla soluzione corrente nell’Area 1 (Teal) e apre il Calcolatore pH.' }
          ]
        },
        {
          heading: 'Reagenti Personalizzati & Backup',
          items: [
            { term: '+ Nuovo Reagente', desc: 'Apre il modulo per aggiungere un acido, una base o un tampone personalizzato. Basta digitare UNO qualsiasi tra pKa, Ka, pKb o Kb: gli altri tre vengono convertiti automaticamente in tempo reale.' },
            { term: 'Genera automaticamente il sale coniugato', desc: 'Se lasciato attivo, crea insieme all’acido (o base) anche il corrispondente sale sodico (o cloridrato), rendendo la tua molecola subito utilizzabile come coppia coniugata in Progetta Tampone.' },
            { term: 'Esporta / Importa JSON', desc: 'Salva su file .json tutti i tuoi reagenti personalizzati e le tue ricette archiviate, così puoi trasferirli su un altro PC o farne un backup di sicurezza.' }
          ]
        }
      ]
    },

    flowchart: {
      id: 'flowchart',
      badge: 'Mappa Operativa · Smeraldo',
      colorVar: 'var(--area-flow)',
      softVar: 'var(--area-flow-soft)',
      borderVar: 'var(--area-flow-border)',
      title: 'Guida al Diagramma di Flusso & Controlli Globali',
      overview: 'Il Diagramma di Flusso funge da bussola visiva per scegliere subito l’area giusta in base ai dati che hai a disposizione. Ogni colore del diagramma corrisponde fedelmente al colore dell’area nel software.',
      sections: [
        {
          heading: 'Come leggere e usare il Diagramma',
          items: [
            { term: 'Codice Colore Sincronizzato', desc: 'Teal = Calcolatore pH (Area 1); Blu = Progetta Tampone (Area 2); Viola = Henderson-Hasselbalch (Area 3); Ambra = Database Ka/Kb (Area 4).' },
            { term: 'Corsie Cliccabili & Pulsanti "?"', desc: 'Cliccando una qualsiasi corsia colorata del diagramma entri subito in quell’area; cliccando il "?" nell’angolo della corsia apri la sua guida dettagliata senza lasciare il diagramma.' },
            { term: 'Flussi Combinati (1 clic)', desc: 'Le aree dialogano tra loro: puoi partire da Henderson-Hasselbalch (Viola) → inviare i dati a Progetta Tampone (Blu) → simulare la ricetta nel Calcolatore pH (Teal).' },
            { term: 'Stampa Diagramma', desc: 'Permette di stampare o salvare in PDF la mappa operativa come promemoria da tenere in laboratorio.' }
          ]
        },
        {
          heading: 'Controlli Globali (Intestazione in Alto a Destra)',
          items: [
            { term: 'Temperatura T (°C)', desc: 'Valida in tutto il software (0–60 °C): aggiorna automaticamente pKw(T) dell’acqua e i pKa sensibili alla temperatura tramite i coefficienti d(pKa)/dT (es. Tris varia di −0.028 pH/°C).' },
            { term: 'Switch Davies (I)', desc: 'Attiva la correzione dei coefficienti di attività ionica (equazione di Davies). A riposo usa il modello ideale (γ = 1); attivandolo riproduce con alta fedeltà il pH reale misurato al pH-metro (soprattutto per tamponi fosfato, citrato e carbonato).' },
            { term: 'Ricette (Archivio)', desc: 'Apre il pannello laterale con tutte le soluzioni e ricette tampone salvate sul tuo PC.' },
            { term: 'Tema Chiaro / Scuro', desc: 'Alterna tra interfaccia chiara ad alta leggibilità e modalità scura riposante.' }
          ]
        }
      ]
    }
  };

  root.PHLabHelp = { AREA_HELP };
})(typeof window !== 'undefined' ? window : globalThis);
