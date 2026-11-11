import { prisma } from '../lib/prisma.js';

async function main() {
  let testUserId: string | undefined;

  try {
    // 1. Create test data: User → Repository → Issues
    const user = await prisma.user.create({
      data: {
        name: 'Relationship Test User',
        email: `relationship-test-${Date.now()}@example.com`,
        passwordHash: 'test-hash',
        repositories: {
          create: {
            platform: 'GITHUB',
            externalId: 'relationship-test-repo',
            name: 'test-project',
            fullName: 'test-user/test-project',
            url: 'https://github.com/test-user/test-project',
            issues: {
              create: [
                {
                  title: 'Fix rendering bug',
                  personalStatus: 'TODO',
                },
                {
                  title: 'Improve API performance',
                  personalStatus: 'IN_PROGRESS',
                },
              ],
            },
          },
        },
      },
    });

    testUserId = user.id;

    console.log('CREATE: Test user created:', user.id);

    // 2. Retrieve the user's repositories and their issues
    const repositories = await prisma.repository.findMany({
      where: {
        userId: user.id,
      },
      include: {
        issues: true,
      },
    });

    console.log('RELATIONAL QUERY:', JSON.stringify(repositories, null, 2));

    // 3. Retrieve a repository with its issues and pull requests
    const repository = await prisma.repository.findUnique({
      where: {
        id: repositories[0].id,
      },
      include: {
        issues: true,
        pullRequests: true,
      },
    });

    console.log('REPOSITORY DETAILS:', JSON.stringify(repository, null, 2));

    // 4. Retrieve only TODO issues for the user's repositories
    const todoRepositories = await prisma.repository.findMany({
      where: {
        userId: user.id,
      },
      include: {
        issues: {
          where: {
            personalStatus: 'TODO',
          },
        },
      },
    });

    console.log('TODO ISSUES:', JSON.stringify(todoRepositories, null, 2));

    // 5. Test SetNull behaviour when an issue is deleted
    const testIssue = await prisma.issue.findFirst({
      where: {
        repository: {
          userId: user.id,
        },
      },
    });

    if (!testIssue) {
      throw new Error('Test issue not found');
    }

    const note = await prisma.contributionNote.create({
      data: {
        userId: user.id,
        issueId: testIssue.id,
        title: 'Test relationship note',
        content: 'Checking whether the note survives issue deletion.',
      },
    });

    await prisma.issue.delete({
      where: {
        id: testIssue.id,
      },
    });

    const updatedNote = await prisma.contributionNote.findUnique({
      where: {
        id: note.id,
      },
    });

    console.log('SET NULL TEST:', {
      noteStillExists: updatedNote !== null,
      issueIdAfterDeletion: updatedNote?.issueId,
    });
  } finally {
    // 4. Clean up test data
    if (testUserId) {
      await prisma.user.delete({
        where: {
          id: testUserId,
        },
      });

      console.log('CLEANUP: Test data deleted');
    }

    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('Relationship check failed:', error);
  process.exitCode = 1;
});
