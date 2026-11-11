import { prisma } from '../lib/prisma.js';

async function main() {
  let testUserId: string | undefined;

  try {
    // 1. CREATE: Create a user with a repository and an issue.
    const user = await prisma.user.create({
      data: {
        name: 'Prisma Test User',
        email: `prisma-test-${Date.now()}@example.com`,
        passwordHash: 'test-only-placeholder',
        repositories: {
          create: {
            platform: 'GITHUB',
            externalId: 'prisma-session3-test',
            name: 'test-project',
            fullName: 'test-user/test-project',
            url: 'https://github.com/test-user/test-project',
            issues: {
              create: {
                title: 'Test Prisma database connection',
                personalStatus: 'TODO',
              },
            },
          },
        },
      },
    });

    testUserId = user.id;
    console.log('CREATE: User created:', user.email);

    // 2. FIND: Retrieve the user and related records.
    const foundUser = await prisma.user.findUnique({
      where: { id: user.id },
      include: {
        repositories: {
          include: {
            issues: true,
          },
        },
      },
    });

    console.log('FIND: Repositories found:', foundUser?.repositories.length);

    console.log(
      'RELATIONAL QUERY: Issues found:',
      foundUser?.repositories[0]?.issues.length,
    );

    // 3. UPDATE: Change the issue's personal status.
    const issue = foundUser?.repositories[0]?.issues[0];

    if (!issue) {
      throw new Error('Test issue was not found');
    }

    const updatedIssue = await prisma.issue.update({
      where: { id: issue.id },
      data: { personalStatus: 'DONE' },
    });

    console.log('UPDATE: Issue status:', updatedIssue.personalStatus);

    // 4. DELETE: Delete the test issue.
    await prisma.issue.delete({
      where: { id: issue.id },
    });

    console.log('DELETE: Test issue deleted successfully');
  } finally {
    // Remove the test user and its repository.
    // Repository deletion happens through the Cascade relation.
    if (testUserId) {
      await prisma.user.delete({
        where: { id: testUserId },
      });

      console.log('CLEANUP: Test user and repository deleted');
    }

    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('Prisma test failed:', error);
  process.exitCode = 1;
});
