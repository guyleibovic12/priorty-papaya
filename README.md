<div dir="rtl">

# גשר ווב לפריוריטי

שרת HTTP API ושרת MCP שקוראים מסכים מממשק הווב של פריוריטי, לקריאה בלבד.
השימוש מיועד למשתמש ולסביבה הייעודיים, ובהתאם לאישור שהתקבל מפריוריטי.

**מצב:** נבדק מול מסך דמה בלבד. צריך להתאים את `selectors.json` לממשק האמיתי.

## התקנה ב-Windows

פותחים PowerShell, מחליפים את `https://YOUR-PRIORITY-ADDRESS/` בכתובת הפריוריטי ואת `COMPANY-NAME` בשם הסביבה (החברה), בדיוק כפי שהוא מוצג בפריוריטי, ומריצים:

</div>

```powershell
if(!(Get-Command git -ErrorAction 0)){winget install -e --id Git.Git --accept-source-agreements --accept-package-agreements; $env:Path+=";$env:ProgramFiles\Git\cmd"}; if(!(Test-Path "$HOME\priority-bridge")){git clone https://github.com/guyleibovic12/priorty-papaya "$HOME\priority-bridge"}; git -C "$HOME\priority-bridge" pull --ff-only; powershell -ExecutionPolicy Bypass -File "$HOME\priority-bridge\install.ps1" -Url "https://YOUR-PRIORITY-ADDRESS/" -Company "COMPANY-NAME"
```

<div dir="rtl">

המתקין מתקין Git ו-Node.js אם חסרים, מושך את הקוד, שואל שם משתמש וסיסמה ובודק את החיבור.
אם הבדיקה עוברת ו-Claude Desktop מותקן, הוא מוסיף אליו את השרת ושומר גיבוי של ההגדרות.
אם לא, נשמר `discovery.json` עם מבנה המסך, בלי ערכי שדות ובלי תוכן הטבלה, ולפיו מתאימים את `selectors.json`. תקציר שלו מועתק ללוח, להדבקה בצ'אט.
הרצה חוזרת של אותה שורה מעדכנת את הקוד; Enter משאיר את המשתמש והסיסמה הקיימים.

הסיסמה נשמרת כטקסט רגיל בקובץ `.env` במחשב, ולא נכנסת ל-git.
רשימת המסכים המותרים נמצאת שם תחת `PRIORITY_FORMS`.
למיפוי ידני של כל השלבים: `npm run discover`.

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

- כשמוגדר `PRIORITY_COMPANY`, השרת עובר לסביבה הזו ומוודא ששמה מוצג. אם לא הצליח לוודא, הוא לא קורא כלום.
- `complete: false` אומר שיש, או שייתכן שיש, שורות נוספות. אין להסיק מהתשובה סכומים סופיים.
- אחרי כניסה שנכשלה השרת לא מנסה שוב עד הפעלה מחדש, כדי לא לנעול את המשתמש.
- רק מסכים שרשומים ב-`PRIORITY_FORMS` נגישים. כדאי להגביל את המשתמש לקריאה גם בפריוריטי עצמה.
- הנתונים שה-AI קורא נשלחים לספק ה-AI.
- אם השרת ייחשף מחוץ למחשב המקומי, צריך להציב לפניו HTTPS.

</div>
