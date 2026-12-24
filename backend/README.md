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

В отдельном терминале из backend выполните команду проверки.

```powershell
cd game-server
go run ./cmd/server
```

По умолчанию REDIS_ADDR равен localhost:6379. Для удалённого экземпляра задайте REDIS_ADDR в формате host:port. При необходимости укажите REDIS_USER и REDIS_PASSWORD. Клиент использует обычное TCP-соединение, используйте доверенную сеть.

При успешном PING программа выводит Redis connection OK и завершается. Постоянный игровой цикл пока не реализован.
