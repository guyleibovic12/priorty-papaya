<div dir="rtl">

# גשר ווב לפריוריטי

שרת HTTP API ושרת MCP שקוראים מסכים מממשק הווב של פריוריטי, לקריאה בלבד.
השימוש מיועד למשתמש ולסביבה הייעודיים, ובהתאם לאישור שהתקבל מפריוריטי.

**מצב:** נבדק מול מסך דמה בלבד. צריך להתאים את `selectors.json` לממשק האמיתי.

## התקנה

דרושים Node 22.9 ומעלה ו-Chrome.

1. `npm install`
2. להעתיק את `.env.example` אל `.env` ולמלא. ב-`BROWSER_PATH` לרשום את הנתיב ל-Chrome.
3. `npm run discover`: נפתח דפדפן, ונכנסים ידנית לפי ההוראות. נשמר `discovery.json` עם מבנה המסך, בלי ערכי שדות ובלי תוכן הטבלה.
4. לעדכן את `selectors.json` לפי הקובץ.

## הפעלה

- `npm run api`: שרת HTTP
- `npm run mcp`: שרת MCP ב-stdio

</div>

```
curl -H "Authorization: Bearer $API_TOKEN" "http://127.0.0.1:8080/forms"
curl -H "Authorization: Bearer $API_TOKEN" "http://127.0.0.1:8080/forms/<url-encoded form>?limit=50"
```

```json
{
  "mcpServers": {
    "priority": {
      "command": "node",
      "args": ["--env-file=/path/to/repo/.env", "/path/to/repo/src/mcp.js"]
    }
  }
}
```

<div dir="rtl">

## חשוב לדעת

- `complete: false` אומר שיש, או שייתכן שיש, שורות נוספות. אין להסיק מהתשובה סכומים סופיים.
- אחרי כניסה שנכשלה השרת לא מנסה שוב עד הפעלה מחדש, כדי לא לנעול את המשתמש.
- רק מסכים שרשומים ב-`PRIORITY_FORMS` נגישים. כדאי להגביל את המשתמש לקריאה גם בפריוריטי עצמה.
- הנתונים שה-AI קורא נשלחים לספק ה-AI.
- אם השרת ייחשף מחוץ למחשב המקומי, צריך להציב לפניו HTTPS.

</div>
