# School Attendance System

School Register / Attendance System – Description for Lovable

Build a web-based school register (attendance) system with Admin and Teacher roles.

1️⃣ Admin Panel

The Admin must be able to:

Create classes (e.g. Grade 8A, Grade 9B)

Add students to each class (name, surname, student number)

Assign teachers to classes

Set school periods per day (Period 1, Period 2, etc.)

View attendance reports per:

Class

Student

Date

Teacher

2️⃣ Teacher Panel

The Teacher must be able to:

Log in securely

See only the classes assigned to them

Select:

Class

Date (auto-selected to today)

Period

View a preloaded list of all students in that class

Mark only absent students (unchecked = present)

Submit attendance for each period per day

Prevent duplicate marking for the same class, date, and period

3️⃣ Attendance Rules

Attendance is recorded per period, per day

Default status is Present

Teacher only marks Absent students

Each submission stores:

Class

Student

Date

Period

Status (Absent / Present)

Teacher ID

Timestamp

4️⃣ System Features

Role-based access (Admin / Teacher)

Clean, mobile-friendly UI

Real-time database updates

Validation to prevent missing or duplicate records

Simple dashboard with summaries (e.g. total absentees today)

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://school-register-keeper.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/00daa74f-7287-485c-8649-62fde459e6cf).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
