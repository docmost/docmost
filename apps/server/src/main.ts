import { NestFactory, Reflector } from '@nestjs/core';
import { AppModule } from './app.module';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Logger, NotFoundException, ValidationPipe } from '@nestjs/common';
import { Logger as PinoLogger } from 'nestjs-pino';
import { TransformHttpResponseInterceptor } from './common/interceptors/http-response.interceptor';
import { BodyDepthValidationPipe } from './common/pipes/body-depth-validation.pipe';
import { WsRedisIoAdapter } from './ws/adapter/ws-redis.adapter';
import fastifyMultipart from '@fastify/multipart';
import fastifyCookie from '@fastify/cookie';
import { InternalLogFilter } from './common/logger/internal-log-filter';
import { EnvironmentService } from './integrations/environment/environment.service';
import {
  overrideRequestIp,
  resolveFrameHeader,
  resolveSecurityHeadersForPath,
} from './common/helpers';

// Provider redirects land on the central app host, outside any workspace.
const OAUTH_CALLBACK_PATH =
  /^\/api\/integrations\/oauth\/[^/?#]+\/callback(?:[?#]|$)/;

async function bootstrap() {
  const adapter = new FastifyAdapter({
    trustProxy: true,
    routerOptions: {
      maxParamLength: 1000,
      ignoreTrailingSlash: true,
      ignoreDuplicateSlashes: true,
    },
  });
  // Added before NestFactory.create so it runs ahead of middie copying request.ip for Nest middleware.
  adapter.getInstance().addHook('onRequest', overrideRequestIp);

  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    adapter,
    {
      rawBody: true,
      // captures NestJS internal errors
      logger: new InternalLogFilter(),
      // bufferLogs must be false else pino will fail
      // to log OnApplicationBootstrap logs
      bufferLogs: false,
    },
  );

  app.useLogger(app.get(PinoLogger));

  app.setGlobalPrefix('api', {
    exclude: [
      'robots.txt',
      'share/:shareId/p/:pageSlug',
      'mcp',
      '.well-known/oauth-authorization-server',
      '.well-known/oauth-protected-resource',
      '.well-known/oauth-protected-resource/mcp',
      'docs',
      'docs/:spaceSlug',
      'docs/:spaceSlug/:pageSlug',
    ],
  });

  const reflector = app.get(Reflector);
  const redisIoAdapter = new WsRedisIoAdapter(app);
  await redisIoAdapter.connectToRedis();

  app.useWebSocketAdapter(redisIoAdapter);

  await app.register(fastifyMultipart);
  await app.register(fastifyCookie);

  const environmentService = app.get(EnvironmentService);
  const frameHeader = resolveFrameHeader(
    environmentService.isIframeEmbedAllowed(),
    environmentService.getIframeAllowedOrigins(),
  );
  // Skipped routes:
  //   /api/files/ - attachment controller sets its own CSP we'd overwrite
  //   /share/     - public share pages are safe to embed
  //   /docs/      - public space pages are safe to embed
  //   /forms/     - public forms are safe to embed
  const frameHeaderSkippedPrefixes = [
    '/api/files/',
    '/share/',
    '/docs/',
    ...(environmentService.isBetaBaseForms() ? ['/forms/'] : []),
  ];
  app
    .getHttpAdapter()
    .getInstance()
    .addHook('onSend', (req, reply, payload, done) => {
      if (frameHeaderSkippedPrefixes.some((p) => req.url.startsWith(p))) {
        return done(null, payload);
      }
      const path = req.url.split('?')[0];
      // Path rules (oauth consent, PDF render page) apply even when the global frame header is absent.
      for (const header of resolveSecurityHeadersForPath(path, frameHeader)) {
        reply.header(header.name, header.value);
      }
      done(null, payload);
    });

  app
    .getHttpAdapter()
    .getInstance()
    .addContentTypeParser(
      'application/scim+json',
      { parseAs: 'string' },
      (_, body, done) => {
        try {
          const json = JSON.parse(body.toString());
          done(null, json);
        } catch (err: any) {
          done(err);
        }
      },
    );

  app
    .getHttpAdapter()
    .getInstance()
    .decorateReply('setHeader', function (name: string, value: unknown) {
      this.header(name, value);
    })
    .decorateReply('end', function () {
      this.send('');
    })
    .addHook('preHandler', function (req, reply, done) {
      // don't require workspaceId for the following paths
      const excludedPaths = [
        '/api/auth/setup',
        '/api/health',
        '/api/billing/stripe/webhook',
        '/api/workspace/check-hostname',
        '/api/sso/google',
        '/api/workspace/create',
        '/api/workspace/joined',
        '/api/workspace/find-by-email',
        '/api/integrations/slack/events',
        '/api/integrations/slack/commands',
        '/api/integrations/slack/interactivity',
      ];

      if (
        req.originalUrl.startsWith('/api') &&
        !excludedPaths.some((path) => req.originalUrl.startsWith(path)) &&
        !OAUTH_CALLBACK_PATH.test(req.originalUrl)
      ) {
        if (!req.raw?.['workspaceId'] && req.originalUrl !== '/api') {
          throw new NotFoundException('Workspace not found');
        }
        done();
      } else {
        done();
      }
    });

  app.useGlobalPipes(
    new BodyDepthValidationPipe(),
    new ValidationPipe({
      whitelist: true,
      stopAtFirstError: true,
      transform: true,
    }),
  );

  app.enableCors();
  app.useGlobalInterceptors(new TransformHttpResponseInterceptor(reflector));
  // the signal Nest re-raises by default is ignored when node runs as PID 1
  app.enableShutdownHooks([], { useProcessExit: true });

  const logger = new Logger('NestApplication');

  process.on('unhandledRejection', (reason, promise) => {
    logger.error(`UnhandledRejection, reason: ${reason}`, promise);
  });

  process.on('uncaughtException', (error) => {
    logger.error('UncaughtException:', error);
  });

  const port = process.env.PORT || 3000;
  const host = process.env.HOST || '0.0.0.0';
  await app.listen(port, host, () => {
    logger.log(
      `Listening on http://127.0.0.1:${port} / ${process.env.APP_URL}`,
    );
  });
}

bootstrap().catch((error) => {
  new Logger('Bootstrap').error('Application failed to start', error);
  // Redis and worker handles can keep a failed bootstrap alive without HTTP.
  // Exit so the process supervisor can restart and resume pending upgrade work.
  process.exit(1);
});
