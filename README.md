# Moneytrail

Personal web app to record income, spending and transfers and to analyze them, used on the iPhone from the Home Screen and on the computer. The layout follows the width of the window: from 1000 px up it has a side menu and columns (end of `css/style.css`).

Plain HTML, CSS and JavaScript, with no framework and no build step: the files in this repository are the ones that go online.

Files, code, comments and database structure are in English. The interface and the stored data are in Italian.

## Structure

| Path | Content |
|---|---|
| `index.html` | The single page of the app |
| `css/style.css` | All the styles |
| `js/app.js` | Startup, button actions, fields and forms |
| `js/state.js` | Data in memory and current screen |
| `js/figures.js` | Every calculation: balances, net worth, totals |
| `js/choices.js` | Icons and colors the user can choose from |
| `js/db.js` | Reads from and saves to Supabase |
| `js/storage.js` | Data kept on the phone |
| `js/theme.js` | Light and dark colors |
| `js/device.js` | Blocks the zoom, puts the page back in place after a rotation, keeps "Salva" in sight with the keyboard open |
| `js/dropdown.js` | Lists that open under their field: when adding a movement and in the filters |
| `js/slide.js` | The selection that slides in the menu and in the rows of choices |
| `js/ui.js` | Shared helpers: amounts, dates, messages |
| `js/screens/` | The screens. `manage.js` holds accounts, categories and recurring transactions |
| `js/vendor/` | supabase-js, license of the Lucide icons |
| `sw.js` | Keeps a copy of the app files, to open it without signal. New files must be added to its list |
| `database/` | Database schema: SQL script and diagram |

## Running it locally

JavaScript modules do not load when the file is opened with a double click, so a small local server is needed:

```
python3 -m http.server 8000
```

and open `http://localhost:8000`. It works on the real data: every change is saved to Supabase.

## Database

`database/moneytrail_schema.sql` describes the schema as it is now, already installed, and must not be run again. Later changes go in `database/migrations/`.

- Amounts are signed: negative is money out. The balance of an account is the sum of its transactions and transfers.
- A transfer is one row and never counts as spending. If a different amount arrives (`received_amount`), the difference changes the net worth only.
- With `indirect_deposits` on (a pension fund), the user writes the value and the total of the contributions. New contributions become an adjustment with `is_contribution`, so the return is value − contributions. If the total is left out, the app shows only the growth (`contributions_updated_at` is older than the last value).
- An expense with `covers_months` stays one movement, so balances do not change. In the analysis, the "Ripartito" view divides it over those months, starting from the month of the payment moved by `covers_from` (1 = the month after). Months still to come do not count yet. A recurring expense covers the time until the next payment: every year = 12 months.
- An expense paid with two accounts is two transactions with the same `split_id`, so balances and analysis need nothing special; the lists join them in one row (`joinSplits`). An account with `voucher_value` asks for the number of vouchers instead of the amount. When it is loaded, with an income or a transfer to it, the number can be written too: it fills the amount, and only the amount is stored.
- An account belongs to a type (`account_type`). Accounts of a type with `in_net_worth` off, such as a pension fund, stay out of the Home, the net worth and the general analysis.
- On an account with `tracks_return` on, an adjustment is a gain or a loss: value = opening balance + transfers + income − expenses + return. The adjustment with `is_opening` is the opening balance.
- Every row belongs to a user, and each user sees only their own.
- The name of the user and the parts of the Home switched on or off are in the metadata of the login (`name`, `home`), not in a table.

The code only contains the Supabase publishable key. Data is protected by the login and by the RLS rules. The `secret` key and the database password must never be added here, nor any exported CSV.
