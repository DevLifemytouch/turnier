# Turnierleitung einrichten

Dauert etwa 15 Minuten. Die Namen der Menüpunkte können sich leicht unterscheiden.

## 1. Supabase

1. Auf supabase.com ein vorhandenes Projekt öffnen oder ein neues anlegen. Ein vorhandenes geht problemlos: Alle Tabellen und Funktionen der App beginnen mit `turnier_`.
2. Links **SQL Editor** öffnen, den ganzen Inhalt von `setup.sql` einfügen und **Run** drücken.
3. **Authentication > Users > Add user > Create new user**: deine E-Mail und ein starkes Passwort eintragen, **Auto Confirm User** anhaken. Hast du im Projekt schon einen Benutzer mit Passwort, kannst du den nehmen.
4. Wieder im SQL Editor ausführen, mit deiner E-Mail:

   ```sql
   select public.turnier_make_admin('deine@mail.at');
   ```

5. Nur wenn keine andere App das Projekt nutzt: In den **Authentication**-Einstellungen neue Registrierungen ausschalten. Fremde Konten hätten aber auch sonst keine Schreibrechte.

## 2. Schlüssel eintragen

1. In den Projekteinstellungen unter **API Keys** den **Publishable key** kopieren (oder den alten "anon"-Schlüssel).
2. Die **Project URL** kopieren. Sie sieht so aus: `https://abcdefgh.supabase.co`
3. Beides in `config.js` eintragen und speichern.

**Den geheimen Schlüssel (secret, service_role) nie eintragen oder verschicken.** Der öffentliche Schlüssel darf auf GitHub stehen, denn die Datenbank lässt nur Admins schreiben.

## 3. GitHub Pages

1. Auf GitHub ein neues, **öffentliches** Repository anlegen, zum Beispiel `turnier`.
2. **Add file > Upload files**: alle Dateien aus diesem Ordner hineinziehen (die Dateien selbst, nicht den Ordner) und **Commit changes** drücken.
3. **Settings > Pages**: bei Source **Deploy from a branch** wählen, dann **main** und **/ (root)**, speichern.
4. Nach ein paar Minuten läuft die App unter `https://DEINNAME.github.io/turnier/`.

## 4. Testen

1. Seite öffnen, unten auf **Admin-Login** tippen und anmelden.
2. **Turnier anlegen > Beispiele einfügen** und anlegen.
3. Den Link auf einem zweiten Handy öffnen, ohne Anmeldung. Ergebnisse sollten dort nach etwa einer Sekunde erscheinen. Dauert es bis zu 30 Sekunden, läuft der Live-Kanal nicht: `setup.sql` nochmal ausführen.

## Anmeldeseite

1. **Turnier anlegen**, bei "Wie kommen die Teams rein?" **Über eine Anmeldeseite** wählen, Spieler pro Team, maximale Teamzahl und bei Minecraft die PvP-Modi festlegen.
2. **Verwalten > Anmelde-Link kopieren** und verschicken.
3. Neue Anmeldungen **bestätigen** oder ablehnen. Wer sich angemeldet hat, sehen nur Admins, alle anderen sehen nur die Zahl der belegten Plätze.
4. Am Turniertag **Turnier starten**: schließt die Anmeldung, lost Einzelspieler möglichst nach gemeinsamen Lieblingsmodi zu und zeigt alle Teams zum Prüfen. Danach entsteht der Spielplan.

## Preispool

Beim Anlegen **Preispool für die Spieler** ankreuzen, Betrag, Einheit und Verteilung auf Platz 1 bis 4 festlegen. Unter **Verwalten > Preispool** änderbar, bis das erste Spiel startet.

## Tippspiel

Zuschauer tippen im Reiter **Tippen** und melden sich dafür mit ihrem Discord-Namen an. Jeder Tipp wird einzeln und endgültig abgegeben, möglich bis zum Start des jeweiligen Spiels. Richtiger Sieger 2 Punkte, genaues Ergebnis 1 Extrapunkt, Turniersieger 5 Punkte. Den Gewinner findest du unter **Verwalten > Tippspiel > Auswerten**. Dort lässt sich das Tippspiel auch ausschalten.

## Update von einer älteren Version

`setup.sql` nochmal komplett im SQL Editor ausführen (vorhandene Turniere bleiben) und danach alle Dateien auf GitHub ersetzen. Eine vorhandene Datei `CNAME` (eigene Domain) dabei behalten. Unten auf der Seite steht die Versionsnummer.

## Vor jedem Turnier

Supabase pausiert Gratis-Projekte nach etwa einer Woche mit wenig Nutzung. Schau ein paar Tage vorher ins Dashboard und starte das Projekt bei Bedarf wieder.

## Wenn etwas nicht klappt

- **"Fast fertig" erscheint:** `config.js` ist noch leer oder die URL stimmt nicht.
- **"Du bist angemeldet, aber noch kein Admin":** Schritt 1.4 mit derselben E-Mail wiederholen.
- **"Turnier wird geladen" bleibt stehen:** Auf GitHub liegt noch eine ältere `app.js`. Alle Dateien neu hochladen und ein paar Minuten warten.
- **Live-Daten nicht erreichbar:** Projekt pausiert, oder URL oder Schlüssel ist falsch.
