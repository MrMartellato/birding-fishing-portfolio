# Birding & Fishing Life List Portfolio

A beautiful photo portfolio website for showcasing birding and fishing life lists.

## Features

- Separate sections for birding and fishing life lists
- Admin-only photo upload functionality
- Photo metadata: Species name, Scientific name, and capture date
- Modern, responsive UI

## Setup

1. Install dependencies:
```bash
npm install
```

2. Set up environment variables:
Create a `.env.local` file with:
```
ADMIN_PASSWORD=your_secure_password_here
JWT_SECRET=your_jwt_secret_here
```

3. Run the development server:
```bash
npm run dev
```

4. Open [http://localhost:3000](http://localhost:3000) in your browser.

## Admin Access

Navigate to `/admin` to upload photos. You'll need to log in with the password set in your `.env.local` file.

