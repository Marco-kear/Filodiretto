# Filoguidato

Gioco di guerra 3D per browser e smartphone: lanciamissili filoguidati, ambiente distruttibile, carriera, negozio, battaglie a turni tra due giocatori e battaglia campale in tempo reale su 14 mappe.

**Si gioca qui:** https://marco-kear.github.io/Filodiretto/

## Com'è fatto

- `index.html` e i file `.js` sono il gioco: non c'è nulla da compilare. La grafica usa three.js, caricato da jsDelivr.
- I progressi e i crediti restano nel browser del dispositivo (localStorage).
- La pubblicazione avviene dal ramo `gh-pages`, tenuto uguale a `main`.

## Servizi collegati

Progetto Supabase «trio» (`bghnsvjloiplduppphxx`):

| Funzione | A cosa serve | Tabella |
| --- | --- | --- |
| `filoguidato-battle` | stanze e turni delle battaglie tra due giocatori | `filoguidato_battles` |
| `filoguidato-credits` | registra i pagamenti Stripe (`/webhook`) e consegna i crediti una sola volta (`/claim`) | `filoguidato_purchases` |

Il codice delle due funzioni è in `supabase/functions/`. La chiave del webhook Stripe sta nei segreti del progetto (`STRIPE_WEBHOOK_SECRET`), non in questo repository.

I pacchetti di crediti sono quattro Payment Link di Stripe (venditore MLK srls). Dopo il pagamento Stripe riporta il giocatore all'indirizzo del gioco con `?session_id=…`. Se l'indirizzo del gioco cambia, vanno aggiornati i quattro link; nel frattempo gli acquisti si spengono da `PAY.open` in `game.js`.
