SELECT
    wd."deliveryId",
    wd."eventType",
    wd."action",
    wd."status" AS "deliveryStatus",
    wd."attempts" AS "deliveryAttempts",
    i."id" AS "localIssueId",
    i."externalId" AS "githubIssueId",
    r."fullName",
    sj."resourceType",
    sj."status" AS "syncStatus",
    sj."nextRunAt",
    sj."rerunRequested"
FROM "WebhookDelivery" wd
LEFT JOIN "Repository" r
    ON r."platform" = 'GITHUB'
    AND r."externalId" = wd."payload"->'repository'->>'id'
LEFT JOIN "Issue" i
    ON i."repositoryId" = r."id"
    AND i."externalId" = wd."payload"->'issue'->>'id'
LEFT JOIN "SyncJob" sj
    ON sj."resourceId" = i."id"
WHERE wd."provider" = 'GITHUB'
ORDER BY wd."receivedAt" DESC
LIMIT 10;