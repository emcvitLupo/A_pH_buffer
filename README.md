# pH & Buffer Lab

Software desktop offline professionale per il calcolo rigoroso del **pH di soluzioni e tamponi**, la **progettazione inversa di soluzioni tampone** e la **correzione esatta del pH in laboratorio**.

## Avvio rapido su Windows
- Fai doppio clic su **`Avvia_pH_Buffer_Lab.bat`** per aprire il programma in una finestra desktop dedicata (100% offline, nessuna installazione richiesta).
- In alternativa, apri direttamente **`index.html`** con qualsiasi browser moderno.

## Funzionalità principali
1. **Calcolatore pH (Equilibrio Esatto + Correzione pH)**
   - Risoluzione tramite bilancio di carica esatto (acidi/basi forti, deboli monoprotici e poliprotici fino a tetraprotici come EDTA, idrolisi salina, anfoliti, borace, $\text{H}_2\text{SO}_4$, $K_w(T)$, correzione Davies opzionale).
   - Unità flessibili per ogni reagente: `M`, `mM`, massa in `g` (con purezza %), volume `mL` da soluzione madre (`M`) o liquido commerciale (`% p/p` + densità).
   - Indicatore cromatico live sincronizzato al pH, `pOH`, `[H⁺]`, **capacità tamponante ($\beta$)**, **forza ionica ($I$)**, distribuzione delle specie all'equilibrio.
   - **Correzione pH esatta (± mL)**: calcola il volume preciso (inclusa la diluizione) di `NaOH`/`KOH`/`HCl`/`HNO₃` per portare la soluzione corrente a un nuovo pH target e lo applica con 1 clic.
   - **Grafici SVG interattivi**: curva di titolazione + $\beta$ con **esportazione CSV per Excel** e diagramma di speciazione $\alpha(\text{pH})$ con fasce $\text{p}K_a \pm 1$.

2. **Progetta Tampone (Da pH Target a Ricetta + Stabilità)**
   - Suggeritore automatico di **32 sistemi tampone** ordinati per vicinanza al $\text{p}K_a$ (con $K_a / \text{p}K_a$ e $K_b / \text{p}K_b$).
   - 3 vie di sintesi: **Coppia coniugata**, **Acido + Base forte**, **Base + Acido forte**, con calcolo di pesate (`g`/`mg`) e volumi (`mL`).
   - **Forza ionica target opzionale** con calcolo automatico dei grammi di `NaCl` o `KCl` (autoconsistente anche con Davies attivo).
   - **Diagnostica Stabilità Tampone**: simula diluizione `1:2` e `1:10`, temperatura (`4 °C`, `20 °C`, `25 °C`, `37 °C`) e resistenza in mL di acido/base 1 M prima di $\Delta\text{pH} = \pm 0.5$.
   - Protocollo operativo passo-passo, trasferimento 1-clic al Calcolatore pH e **stampa / PDF in formato scheda SOP**.

3. **Archivio "Le mie Ricette" & Database $K_a / K_b$ (70+ Reagenti)**
   - Pannello laterale a scomparsa per salvare, organizzare e ricaricare in 1 clic soluzioni e ricette tampone.
   - Oltre **70 reagenti** integrati + aggiunta di reagenti personalizzati con conversione bidirezionale $\text{p}K_a / K_a / \text{p}K_b / K_b$ e backup completo in **JSON**.

## Verifica test automatici
```powershell
node tests/chemistry.test.js
```
