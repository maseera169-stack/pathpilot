import Project from '../models/Project.js';
import AgentExecution from '../models/AgentExecution.js';
import SkillAssessment from '../models/SkillAssessment.js';

// Counts come straight from MongoDB, scoped to the signed-in student.
export async function summary(req, res) {
  const studentId = req.student._id;
  const [projects, submitted, assessments, analyses, latest] = await Promise.all([
    Project.countDocuments({ studentId }),
    Project.countDocuments({ studentId, status: 'submitted' }),
    SkillAssessment.countDocuments({ studentId }),
    AgentExecution.countDocuments({ studentId, executionStatus: 'completed' }),
    SkillAssessment.find({ studentId }).sort({ createdAt: -1 }).limit(3).select('skill percent level declaredLevel createdAt').lean(),
  ]);
  const assessedSkills = (await SkillAssessment.distinct('skill', { studentId })).length;
  res.json({
    projects: { total: projects, submitted, drafts: projects - submitted },
    skills: { recorded: req.student.skills.length + req.student.programmingLanguages.length, interests: req.student.interests.length },
    assessments: { completed: assessments, skillsAssessed: assessedSkills, latest },
    analyses: { completed: analyses },
  });
}
