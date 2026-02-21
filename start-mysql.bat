@echo off
echo Starting MySQL on port 3308...
taskkill /F /IM mysqld.exe 2>nul
timeout /t 2 /nobreak >nul
start /B "MySQL" "C:\xampp1\mysql\bin\mysqld.exe" --defaults-file="C:\xampp1\mysql\data\my.ini" --standalone
timeout /t 5 /nobreak >nul
echo MySQL started!
"C:\xampp1\mysql\bin\mysql.exe" -u root -h 127.0.0.1 -P 3308 -e "SELECT 'MySQL is running!' AS status;"
