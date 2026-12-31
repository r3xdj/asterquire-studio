export const fixedTopics = "z.array(z.enum(['Cyber', 'OI', 'Dev', 'Math', 'Physics'])).default([])"
export const flexibleTopics = 'z.array(z.string().trim().min(1).max(40)).default([])'
