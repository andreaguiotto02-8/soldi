# Soldi

Piccola app personale per leggere l'estratto conto di Trade Republic (PDF o CSV) e vedere spese per categoria, spese fisse, investimenti, obiettivi di risparmio e avvisi del giorno.

**Questo archivio contiene SOLO il codice.** Nessun estratto conto, nessun dato bancario.

- Tutto viene elaborato nel browser: i file caricati restano sul dispositivo (memoria locale del browser) e non vengono mai inviati a server, IA o servizi esterni. Un blocco di sicurezza (Content-Security-Policy `connect-src 'self'`) impedisce all'app di contattare altri siti.
- L'app non accede ai conti e non esegue operazioni: legge solo il file che carichi tu.
- Le indicazioni sugli investimenti sono informative, non consigli finanziari personalizzati.
- Lettura PDF con [pdf.js](https://github.com/mozilla/pdf.js) (licenza Apache 2.0, in `vendor/`).
