# Soldi

Piccola app personale per leggere l'estratto conto di Trade Republic (PDF o CSV) e vedere spese per categoria, spese fisse, investimenti, obiettivi di risparmio e avvisi del giorno.

**Questo archivio contiene SOLO il codice.** Nessun estratto conto, nessun dato bancario.

- Tutto viene elaborato nel browser: i file caricati restano sul dispositivo (memoria locale del browser) e non vengono mai inviati in chiaro. Una copia di sicurezza automatica, chiusa a chiave sul telefono (AES-256), va nell'archivio privato (`copia.js`). Un blocco di sicurezza (Content-Security-Policy `connect-src 'self' https://api.anthropic.com`) impedisce all'app di contattare altri siti.
- Consigli sugli investimenti (facoltativi, `consigli.js`): solo quando l'utente preme il pulsante, l'app manda a Claude un riassunto di **soli totali arrotondati** (niente movimenti, esercenti, nomi di titoli, ISIN, date). Il testo esatto è visibile prima dell'invio. Serve una chiave API personale, salvata solo nel browser e mai nella copia di sicurezza; in alternativa il riassunto si copia e si incolla a mano in Claude.
- L'app non accede ai conti e non esegue operazioni: legge solo il file che carichi tu.
- Le indicazioni sugli investimenti sono informative, non consigli finanziari personalizzati.
- Lettura PDF con [pdf.js](https://github.com/mozilla/pdf.js) (licenza Apache 2.0, in `vendor/`).
- «Impara» (`impara.js`, `lezioni.js`): lezioni, quiz, glossario e simulatore per imparare. Non è consulenza finanziaria. Gli esempi con i propri dati sono calcolati sul dispositivo.

- «Budget» (`budget.js`, `stipendio.js`): periodi da stipendio a stipendio, budget proposti e modificabili. Calcoli solo sul dispositivo. Non è consulenza finanziaria.
- Prezzi crypto (`prezzi.js`): se ci sono crypto, in Investimenti il telefono legge da CoinPaprika sempre lo stesso elenco di 14, senza chiave e senza inviare dati. Fondi ed ETF si scrivono a mano o col codice Alpha Vantage (`titoli.js`).
- Archivio privato (facoltativo): con una chiave GitHub di sola lettura su `soldi-prezzi` le crypto si leggono prima dal file salvato dal PC; la chiave resta sul telefono, fuori dalla copia di sicurezza.
