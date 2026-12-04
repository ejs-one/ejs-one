// Annexure B - Table 2: Offences and Recommended Corrective Sanctions
// Source: Sunnydale Secondary School Code of Conduct for Learners

export type OffenceGrade = 1 | 2 | 3 | 4;

export interface Offence {
  id: string;
  grade: OffenceGrade;
  offence: string;
  sanction: string;
}

export const OFFENCES: Offence[] = [
  // ---------- GRADE 1 ----------
  { id: "g1-1", grade: 1, offence: "Books / work materials left at home", sanction: "Verbal reprimand, written punishment or detention at break" },
  { id: "g1-2", grade: 1, offence: "Homework not done on time / copied", sanction: "Subtracting marks (homework), written punishment, written notification" },
  { id: "g1-3", grade: 1, offence: "Non-attendance at practices and matches (without valid excuse)", sanction: "Verbal reprimand and written notification" },
  { id: "g1-4", grade: 1, offence: "Inappropriate displays of affection between learners", sanction: "Verbal reprimand and written notification" },
  { id: "g1-5", grade: 1, offence: "Late arrival for class", sanction: "Verbal reprimand and detention at break" },
  { id: "g1-6", grade: 1, offence: "Uncooperative behaviour", sanction: "Verbal reprimand, written punishment, de-merit and warning" },
  { id: "g1-7", grade: 1, offence: "Discourteous behaviour / insolence / temper tantrum", sanction: "Verbal reprimand, written punishment, de-merit and warning" },
  { id: "g1-8", grade: 1, offence: "Foul language", sanction: "Verbal reprimand, written punishment, de-merit and warning" },
  { id: "g1-9", grade: 1, offence: "Defacing desks / walls / books / cases with graffiti", sanction: "Removing graffiti from bags and cases at break, written notification" },
  { id: "g1-10", grade: 1, offence: "Eating / chewing in class", sanction: "Verbal reprimand and detention at break" },
  { id: "g1-11", grade: 1, offence: "Littering", sanction: "Verbal reprimand and detention at break" },
  { id: "g1-12", grade: 1, offence: "Unauthorised use of cell phone on school premises", sanction: "Confiscate cell phone and hand over to SMT (until end of school term)" },
  { id: "g1-13", grade: 1, offence: "Untidiness / unkempt appearance / school dress code not followed", sanction: "Temporary confiscation (uniform / jewellery), written notification, de-merit and warning" },

  // ---------- GRADE 2 ----------
  { id: "g2-1", grade: 2, offence: "Plagiarism or cheating / attempted cheating in class test or assignment", sanction: "Nought for test and warning letter" },
  { id: "g2-2", grade: 2, offence: "Damage to property / possession of other learners' property", sanction: "Repair / replacement, warning letter and Principal's detention" },
  { id: "g2-3", grade: 2, offence: "Defiance / disregarding an authority figure's instructions", sanction: "Suspension from class, warning letter and Principal's detention" },
  { id: "g2-4", grade: 2, offence: "Detention – non-attendance", sanction: "Making up missed detention, warning letter and an information hearing" },
  { id: "g2-5", grade: 2, offence: "Disregarding test / examination procedures", sanction: "Warning letter and Principal's detention" },
  { id: "g2-6", grade: 2, offence: "Disruptive / uncooperative in class", sanction: "Identification of culprit/s and grade teacher to organise corrective measures" },
  { id: "g2-7", grade: 2, offence: "Disruptive behaviour frustrating teaching and learning in the classroom", sanction: "Warning letter and detention" },
  { id: "g2-8", grade: 2, offence: "Repeated dress code infringements (including hair and personal grooming)", sanction: "After three (3) warnings, Principal's detention" },
  { id: "g2-9", grade: 2, offence: "Fighting", sanction: "Warning letter and suspension from class / school" },
  { id: "g2-10", grade: 2, offence: "Firecrackers", sanction: "Warning letter and detention" },
  { id: "g2-11", grade: 2, offence: "Forgery (e.g. parent / guardian's signature)", sanction: "Warning letter and detention" },
  { id: "g2-12", grade: 2, offence: "Gambling on or off school property", sanction: "1st: Special detention. 2nd: Special detention. 3rd: Information disciplinary hearing, special detention and professional counselling (all money confiscated)" },
  { id: "g2-13", grade: 2, offence: "Graffiti: books, case, desks, walls, etc.", sanction: "Removal, warning letter and Principal's detention" },
  { id: "g2-14", grade: 2, offence: "Late for school – three (3) days", sanction: "Phone call to parents and sent home" },
  { id: "g2-15", grade: 2, offence: "Late arrival at school after 8:00am", sanction: "Phone call to parents and sent home" },
  { id: "g2-16", grade: 2, offence: "Lying", sanction: "Warning letter and detention" },
  { id: "g2-17", grade: 2, offence: "Offensive material", sanction: "Warning letter and detention" },
  { id: "g2-18", grade: 2, offence: "Smoking – possession / holding cigarette / caught in the act on or off school property", sanction: "1st: Special detention. 2nd: Special detention. 3rd: Formal disciplinary hearing, special detention and professional counselling (all cigarettes and lighters confiscated)" },
  { id: "g2-19", grade: 2, offence: "Smoking – selling cigarettes on or off school property", sanction: "1st: Information disciplinary hearing, warning letter and special detention. 2nd: Formal disciplinary hearing, warning letter and special detention" },
  { id: "g2-20", grade: 2, offence: "Spitting", sanction: "Principal's detention" },
  { id: "g2-21", grade: 2, offence: "Sticking a sharp object (pin, pen, nib, etc.) into a fellow learner", sanction: "Warning letter and detention" },
  { id: "g2-22", grade: 2, offence: "Substance abuse – possession / sniffing of unauthorised substance (meths, benzene, thinners, etc.)", sanction: "Information hearing, warning letter and detention" },
  { id: "g2-23", grade: 2, offence: "Threatening assault / intimidation of a fellow learner", sanction: "Phone call to parents, warning letter and detention" },
  { id: "g2-24", grade: 2, offence: "Truancy – bunking a lesson", sanction: "Principal's detention" },
  { id: "g2-25", grade: 2, offence: "Truancy – bunking a day or part of a day", sanction: "Phone call to parents, warning letter and detention" },
  { id: "g2-26", grade: 2, offence: "Vandalism – defacing / damaging / breaking school property", sanction: "Phone call to parents, warning letter and detention" },
  { id: "g2-27", grade: 2, offence: "Verbal abuse of a fellow learner", sanction: "Phone call to parents, repairs / payments of damages, warning letter and detention" },

  // ---------- GRADE 3 ----------
  { id: "g3-1", grade: 3, offence: "Alcohol – possession at school or on a school outing / smelling of liquor / under the influence", sanction: "Removal from school, disciplinary hearing, warning letter, community service and detention" },
  { id: "g3-2", grade: 3, offence: "Assault on a fellow learner (causing bodily harm)", sanction: "Suspension from class / school. Disciplinary hearing, warning letter, community service and detention" },
  { id: "g3-3", grade: 3, offence: "Bullying / intimidation", sanction: "Warning letter, community service and detention" },
  { id: "g3-4", grade: 3, offence: "Cheating / attempted cheating in examination / cycle test / portfolio work", sanction: "Nought and warning letter" },
  { id: "g3-5", grade: 3, offence: "Cheating / attempted cheating in final Grade 12 examination", sanction: "Implementation of official provincial procedures" },
  { id: "g3-6", grade: 3, offence: "Possession / distribution of test or examination material prior to the test or examination being written", sanction: "Disciplinary hearing, nought for test / examination, warning letter, community service, detention / official provincial procedures for Grade 12" },
  { id: "g3-7", grade: 3, offence: "On-going disruptive behaviour in the classroom (frustrating school's educational programme)", sanction: "Suspension from class / school. Disciplinary hearing, warning letter, community service and detention" },
  { id: "g3-8", grade: 3, offence: "Disruptive behaviour on school property or on school sponsored fixture / outing / trip / tour", sanction: "Suspension from class / school. Disciplinary hearing, warning letter, community service and detention" },
  { id: "g3-9", grade: 3, offence: "Engaging in a conspiracy to disrupt the proper functioning of school through collective action", sanction: "Suspension from class / school. Disciplinary hearing, warning letter, community service and detention" },
  { id: "g3-10", grade: 3, offence: "Drugs – consumption not associated with school", sanction: "Interview with parents, professional intervention" },
  { id: "g3-11", grade: 3, offence: "Gangs – promoting / forming / associating with / furthering activities of school gangs / social groups", sanction: "Suspension from school, disciplinary hearing, warning letter and detention" },
  { id: "g3-12", grade: 3, offence: "Involving / attempting to involve outsiders in disputes between learners", sanction: "Suspension from class / school. Disciplinary hearing, warning letter, community service and detention" },
  { id: "g3-13", grade: 3, offence: "Pornography – distribution at school", sanction: "Warning letter, community service and detention" },
  { id: "g3-14", grade: 3, offence: "Public indecency", sanction: "Disciplinary hearing, warning letter, community service and detention" },
  { id: "g3-15", grade: 3, offence: "Racist conduct that defames a learner / teacher", sanction: "Suspension from class / school. Disciplinary hearing, warning letter, community service and detention" },
  { id: "g3-16", grade: 3, offence: "Improper suggestions of a sexual nature", sanction: "Disciplinary hearing, warning letter, community service and detention" },
  { id: "g3-17", grade: 3, offence: "Sexual harassment of teacher / learner", sanction: "Suspension from class / school. Disciplinary hearing, warning letter, community service and detention" },
  { id: "g3-18", grade: 3, offence: "Threatening to assault / intimidating a teacher", sanction: "Suspension from class / school. Disciplinary hearing, warning letter, community service and detention" },
  { id: "g3-19", grade: 3, offence: "Verbal abuse of a teacher", sanction: "Suspension from class / school. Disciplinary hearing, warning letter, community service and detention" },
  { id: "g3-20", grade: 3, offence: "Bringing the school's name into disrepute", sanction: "Suspension from class / school. Disciplinary hearing, warning letter, community service and detention" },
  { id: "g3-21", grade: 3, offence: "Bringing the school's name into disrepute (aggravated)", sanction: "Disciplinary / Tribunal hearing. Suspension from school" },
  { id: "g3-22", grade: 3, offence: "Posting on social media platforms any material that brings the school's name into disrepute", sanction: "Disciplinary / Tribunal hearing. Suspension from school" },
  { id: "g3-23", grade: 3, offence: "Without permission, posting on social media material that portrays the image of the school negatively", sanction: "Disciplinary / Tribunal hearing. Suspension from school" },
  { id: "g3-24", grade: 3, offence: "Using school equipment to access pornographic material or for any non-schoolwork purpose", sanction: "Disciplinary / Tribunal hearing. Suspension from school" },
  { id: "g3-25", grade: 3, offence: "Hacking into the school's network", sanction: "Disciplinary / Tribunal hearing. Suspension from school" },

  // ---------- GRADE 4 ----------
  { id: "g4-1", grade: 4, offence: "Alcohol – drinking / drunk at school or on school outing", sanction: "Suspension from school. Disciplinary hearing, warning letter, community service and detention / expulsion" },
  { id: "g4-2", grade: 4, offence: "Alcohol – drinking in public", sanction: "Suspension from school. Disciplinary hearing, warning letter, community service and detention / expulsion" },
  { id: "g4-3", grade: 4, offence: "Assault on a learner causing serious bodily harm", sanction: "Suspension from school. Disciplinary hearing and expulsion" },
  { id: "g4-4", grade: 4, offence: "Assault on a teacher", sanction: "Suspension from school. Disciplinary hearing and expulsion" },
  { id: "g4-5", grade: 4, offence: "Bribery / attempted bribery of any person in respect of any test / examination material", sanction: "Disciplinary hearing, warning letter, community service and detention / expulsion" },
  { id: "g4-6", grade: 4, offence: "Dangerous weapon or object (e.g. knife) – possession at school", sanction: "Suspension from school, disciplinary hearing, appropriate punishment (e.g. community service, detention / expulsion)" },
  { id: "g4-7", grade: 4, offence: "Dangerous weapon or object (e.g. firearm) – possession at school / on school outing", sanction: "Suspension from school, disciplinary hearing, appropriate punishment (e.g. expulsion)" },
  { id: "g4-8", grade: 4, offence: "Drugs / illegal substances – possession at school / on school property", sanction: "Suspension from school. Disciplinary hearing, warning letter, community service and detention" },
  { id: "g4-9", grade: 4, offence: "Drugs / illegal substances – consumption / under the influence at school / on school property", sanction: "Suspension from school. Disciplinary hearing, warning letter, community service, detention and professional counselling" },
  { id: "g4-10", grade: 4, offence: "Drugs / illegal substances – dealing (pushing) at school / on school outing", sanction: "Suspension from school. Disciplinary hearing and expulsion" },
  { id: "g4-11", grade: 4, offence: "Forgery of any document or signature to the potential / actual prejudice of the school", sanction: "Disciplinary hearing, warning letter, community service and detention / expulsion" },
  { id: "g4-12", grade: 4, offence: "Fraud (financial)", sanction: "Suspension from school. Disciplinary hearing, compensation, warning letter, community service and detention / expulsion" },
  { id: "g4-13", grade: 4, offence: "Hostage-taking", sanction: "Suspension from school. Disciplinary hearing and expulsion" },
  { id: "g4-14", grade: 4, offence: "Satanic practices that damage property or cause harm to people or other living creatures", sanction: "Suspension from school. Disciplinary hearing, warning letter, community service, detention and professional counselling / expulsion" },
  { id: "g4-15", grade: 4, offence: "Sexual assault / rape", sanction: "Suspension from school. Disciplinary hearing and expulsion" },
  { id: "g4-16", grade: 4, offence: "Theft / dishonest conduct to the prejudice of another person", sanction: "Disciplinary hearing, replacement of stolen article, warning letter, community service and detention / expulsion" },
  { id: "g4-17", grade: 4, offence: "Trading in test / examination material for personal monetary gain", sanction: "Disciplinary hearing, warning letter, community service and detention / expulsion" },
  { id: "g4-18", grade: 4, offence: "Vandalism – malicious damage to school / teacher's property", sanction: "Disciplinary hearing, repair damage, warning letter, community service and detention / expulsion" },
  { id: "g4-19", grade: 4, offence: "Engaging or attempting to engage in sexual intercourse on school premises and/or whilst in school uniform", sanction: "Disciplinary / Tribunal hearing and suspension from school" },
];

export const GRADE_META: Record<OffenceGrade, { label: string; description: string; color: string }> = {
  1: { label: "Grade 1", description: "Minor – classroom level", color: "text-emerald-600" },
  2: { label: "Grade 2", description: "Moderate – warning letter / detention", color: "text-amber-600" },
  3: { label: "Grade 3", description: "Serious – disciplinary hearing", color: "text-orange-600" },
  4: { label: "Grade 4", description: "Severe – suspension / expulsion", color: "text-red-600" },
};

export function getOffencesByGrade(grade: OffenceGrade): Offence[] {
  return OFFENCES.filter((o) => o.grade === grade);
}

export function getOffenceById(id: string): Offence | undefined {
  return OFFENCES.find((o) => o.id === id);
}
