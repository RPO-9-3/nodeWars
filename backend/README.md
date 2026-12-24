# Локальный запуск хранилищ NodeWars

Запустите PostgreSQL и Redis или укажите адреса доступных экземпляров. Команды для PowerShell выполняются из каталога backend. Нужны JDK 21 и Go 1.24.4 или новее.

## PostgreSQL и meta-service

В psql под администратором один раз создайте роль и базу. Команда \password запросит новый пароль.

```sql
CREATE ROLE nodewars LOGIN;
\password nodewars
CREATE DATABASE nodewars OWNER nodewars;
```

```powershell
cd meta-service
$env:DB_PASSWORD = [System.Net.NetworkCredential]::new('', (Read-Host 'Пароль nodewars' -AsSecureString)).Password
.\mvnw.cmd "-Dtest=PostgresIT" test
.\mvnw.cmd spring-boot:run
```

Тест выполняет SELECT 1. Обычный запуск тестов не требует работающей базы. По умолчанию DB_URL равен jdbc:postgresql://localhost:5432/nodewars, DB_USER равен nodewars. Для другой базы задайте эти переменные перед запуском. Пароль храните вне Git.

## Redis и game-server

В отдельном терминале из backend запустите сервер при работающем Redis.

```powershell
cd game-server
go run ./cmd/server
```

По умолчанию REDIS_ADDR равен localhost:6379. Для удалённого экземпляра задайте REDIS_ADDR в формате host:port. При необходимости укажите REDIS_USER и REDIS_PASSWORD. Клиент использует обычное TCP-соединение, используйте доверенную сеть.

После проверки Redis сервер принимает HTTP-запросы на 127.0.0.1:8081. Другой адрес можно задать через GAME_ADDR в формате host:port. Если Redis недоступен при запуске, процесс завершится с ошибкой.

В другом терминале выполните `curl.exe -i http://127.0.0.1:8081/health`. При доступном Redis ответ будет 200 с JSON `{"status":"ok","redis":"up"}`. Если связь потеряна, сервер вернёт 503 и повторит проверку при следующем запросе. После восстановления Redis перезапускать сервер не нужно.

Для остановки нажмите Ctrl+C. Для запуска тестов из game-server выполните `go test ./...`.

## Регистрация и вход

При запуске meta-service создаёт таблицу players в PostgreSQL. У роли должны быть права на создание таблиц в схеме. Для проверки API используйте отдельную тестовую базу и команду `.\mvnw.cmd "-Dtest=AuthIT,PostgresIT" test`.

Запустите meta-service, затем в frontend/web выполните `npm ci` и `npm run dev`. Откройте адрес Vite. Запросы /api/auth направляются на 127.0.0.1:8080. Redis для входа не требуется.

POST /api/auth/register и POST /api/auth/login принимают JSON с полями username и password. Имя содержит 3–24 латинские буквы, цифры или подчёркивания. Регистр при поиске не учитывается. Пароль от 8 символов до 72 байт UTF-8 хранится в виде хеша BCrypt.

После регистрации или входа браузер получает HttpOnly cookie на 2 часа. GET /api/auth/me возвращает id и username. POST /api/auth/logout с JSON {} удаляет cookie из браузера. Выданный JWT остаётся действительным до истечения срока.

По умолчанию ключ генерируется при старте и сессии сбрасываются после перезапуска. Для постоянного ключа задайте JWT_SECRET в Base64 из минимум 32 случайных байт вне Git. При развёртывании используйте HTTPS, COOKIE_SECURE=true и проксируйте /api с того же домена.

## Создание комнаты

Запустите оба сервиса и Vite. После входа нажмите «Создать комнату». Код можно скопировать. При обновлении страницы нажмите кнопку ещё раз, чтобы получить код той же комнаты до истечения 30 минут.

Vite направляет POST /api/rooms на Go (127.0.0.1:8081). Для развёртывания настройте такое же правило перед общим маршрутом /api. Запрос отправляется с Content-Type application/json, телом {} и cookie nw_session. Go проверяет владельца через GET /api/auth/me на META_URL (по умолчанию http://127.0.0.1:8080).

Ответ содержит code, ownerId, status и expiresAt. Новая комната получает 201, существующая — 200. Redis хранит комнату по ключу nodewars:room:<код> и запись владельца nodewars:waiting:<id> с одинаковым сроком действия. Повторный запрос не продлевает срок.
