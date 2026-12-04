# Subject-specific learner lists

## What will change
- Add a **Manage learners** action to each class, subject, and teacher assignment in the Admin Teacher Assignment page.
- Let the admin search, select, select all, or clear learners from that class, then save the subject roster.
- Show the selected learner count beside each subject-teacher assignment.
- Update teacher attendance so subject periods use only learners assigned to that teacher's subject for that class.
- Keep Registration attendance unchanged so the full registration class still appears.
- Preserve the current full-class behaviour until an admin saves a subject roster, avoiding disruption to existing assignments.

## Technical details
- Use the existing learner-to-subject records for roster membership; no new learner data table is needed.
- Resolve the teacher's subject from the existing class-subject-teacher assignment. If a teacher has multiple subjects in one class, show a subject selector.
- Validate the saved roster and attendance loading paths, including the Business Studies / Grade 11B example.
