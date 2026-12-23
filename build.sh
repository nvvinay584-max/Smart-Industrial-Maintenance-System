#!/usr/bin/env bash
set -o errexit

echo "==> Installing Python backend dependencies..."
pip install --upgrade pip
pip install -r backend/requirements.txt

echo "==> Building React frontend..."
cd frontend
npm ci
npm run build
cd ..

echo "==> Collecting static files & running migrations..."
cd backend
python manage.py collectstatic --noinput
python manage.py migrate --noinput
python manage.py seed_data
cd ..

echo "==> Build completed successfully!"
