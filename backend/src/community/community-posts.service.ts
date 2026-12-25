import { Injectable } from '@nestjs/common';
import { CommunityPostType, Prisma } from '@prisma/client';
import { isOperator } from '../common/operators';
import { PrismaService } from '../prisma/prisma.service';
import { CommunityAccessService } from './community-access.service';
import { CommunityActivityService } from './community-activity.service';
import { closeOrphanReports } from './community-reports';
import { commentsPerMinute, postsPerHour } from './community.config';
import {
  COMMENTS_PAGE_SIZE,
  CommunityErrorCode,
  EDITS_PER_HOUR,
  MENTIONS_MAX,
  PHOTO_POST_MAX_MEDIA,
  PHOTO_POST_MIN_MEDIA,
  QUESTION_POST_MAX_MEDIA,
  REPLIES_PER_COMMENT,
  SEARCH_MAX_TERMS,
  toCommunityCategory,
} from './community.constants';
import { badRequest, conflict, forbidden, notFound } from './community.errors';
import {
  CommentRow,
  CommentView,
  CommunityPresenter,
  PostView,
  commentSelect,
  postSelect,
} from './community.presenter';
import { afterCursor, decodeCursor, paginate } from './cursor';
import { mentionedKeys } from './mentions';
import {
  CommunityMediaService,
  MediaViewer,
} from './media/community-media.service';
import { cleanAlt, cleanText, hasVisibleText, literal } from './text-filters';
import {
  CreateCommentDto,
  CreatePostDto,
  FeedQueryDto,
  UpdateCommentDto,
  UpdatePostDto,
  UserPostsQueryDto,
} from './dto/community.dto';

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

/**
 * Publications, commentaires, « j'aime » et fils.
 *
 * Visibilité pour un lecteur : contenu VISIBLE (l'auteur voit aussi ses contenus masqués), auteur
 * avec un profil actif, aucun blocage entre l'auteur et le lecteur dans un sens ou dans l'autre.
 * Séparation stricte : seuls le nom et l'espèce d'un animal lié sont lus (jamais le carnet).
 */
@Injectable()
export class CommunityPostsService {
  private readonly presenter: CommunityPresenter;

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CommunityAccessService,
    private readonly media: CommunityMediaService,
    private readonly activity: CommunityActivityService,
  ) {
    this.presenter = new CommunityPresenter(media);
  }

  // -------------------------------------------------------------------------
  // Fils
  // -------------------------------------------------------------------------

  private visiblePosts(viewerId: string): Prisma.CommunityPostWhereInput {
    return {
      status: 'VISIBLE',
      author: this.access.visibleAuthor(viewerId),
    };
  }

  /**
   * Réponses qu'un lecteur peut voir : visibles, d'un membre actif sans blocage, et dont la réponse
   * parente l'est aussi. Base du compteur affiché sous une publication.
   */
  private readableComments(
    viewerId: string,
  ): Prisma.CommunityCommentWhereInput {
    const visible = {
      status: 'VISIBLE' as const,
      author: this.access.visibleAuthor(viewerId),
    };
    return { ...visible, OR: [{ parentId: null }, { parent: visible }] };
  }

  private selectFor(viewerId: string) {
    return postSelect(viewerId, this.readableComments(viewerId));
  }

  /**
   * Fil récent, curseur (createdAt, id) décroissant : la date seule range les publications, dans le
   * fil global comme dans celui des abonnements (membres et thèmes suivis). Options : thème,
   * catégorie d'espèce, type, recherche.
   */
  async feed(viewerId: string, q: FeedQueryDto): Promise<Page<PostView>> {
    await this.access.loadActor(viewerId);
    const where: Prisma.CommunityPostWhereInput = {
      AND: [
        this.visiblePosts(viewerId),
        q.category ? { speciesCategory: q.category } : {},
        q.type ? { type: q.type } : {},
        q.speciesId ? { speciesId: q.speciesId } : {},
        q.scope === 'following' ? followedBy(viewerId) : {},
        ...searchTerms(q.q),
        afterCursor(decodeCursor(q.cursor)),
      ],
    };
    return this.listPosts(viewerId, where, q.limit);
  }

  /** Publications d'un membre (par pseudo). L'auteur voit aussi ses contenus masqués. */
  async userFeed(
    viewerId: string,
    handle: string,
    q: UserPostsQueryDto,
  ): Promise<Page<PostView>> {
    const authorId = await this.access.resolveVisibleHandle(viewerId, handle);
    const where: Prisma.CommunityPostWhereInput = {
      AND: [
        { authorId },
        authorId === viewerId ? {} : { status: 'VISIBLE' },
        q.type ? { type: q.type } : {},
        afterCursor(decodeCursor(q.cursor)),
      ],
    };
    return this.listPosts(viewerId, where, q.limit);
  }

  private async listPosts(
    viewerId: string,
    where: Prisma.CommunityPostWhereInput,
    limit: number,
  ): Promise<Page<PostView>> {
    const rows = await this.prisma.communityPost.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: this.selectFor(viewerId),
    });
    const page = paginate(rows, limit);
    return {
      items: await this.withMentions(
        page.items.map((r) => this.presenter.post(r, viewerId)),
        viewerId,
      ),
      nextCursor: page.nextCursor,
    };
  }

  /** Publications enregistrées, la dernière enregistrée d'abord ; privé. */
  async savedPosts(
    viewerId: string,
    q: { cursor?: string; limit: number },
  ): Promise<Page<PostView>> {
    await this.access.loadActor(viewerId);
    const rows = await this.prisma.communitySavedPost.findMany({
      where: {
        AND: [
          {
            userId: viewerId,
            post: {
              OR: [{ authorId: viewerId }, this.visiblePosts(viewerId)],
            },
          },
          afterCursor(decodeCursor(q.cursor)),
        ],
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: q.limit + 1,
      select: {
        id: true,
        createdAt: true,
        post: { select: this.selectFor(viewerId) },
      },
    });
    const page = paginate(rows, q.limit);
    return {
      items: await this.withMentions(
        page.items.map((r) => this.presenter.post(r.post, viewerId)),
        viewerId,
      ),
      nextCursor: page.nextCursor,
    };
  }

  async save(userId: string, postId: string): Promise<{ saved: true }> {
    await this.access.requireMember(userId);
    await this.readableVisiblePost(userId, postId);
    await this.prisma.communitySavedPost.createMany({
      data: [{ userId, postId }],
      skipDuplicates: true,
    });
    return { saved: true };
  }

  async unsave(userId: string, postId: string): Promise<{ saved: false }> {
    await this.access.loadActor(userId);
    await this.prisma.communitySavedPost.deleteMany({
      where: { userId, postId },
    });
    return { saved: false };
  }

  /**
   * Mentions qui mènent à un profil visible par le lecteur : une requête pour toute la page, réponses
   * comprises. Les autres restent du texte (pseudo inconnu, quitté, membre bloqué).
   */
  private async withMentions<T extends PostView | CommentView>(
    items: T[],
    viewerId: string,
  ): Promise<T[]> {
    const texts: (PostView | CommentView)[] = items.flatMap((item) => [
      item,
      ...('replies' in item ? (item.replies ?? []) : []),
    ]);
    const wanted = new Map(texts.map((t) => [t, mentionedKeys(t.body)]));
    const keys = [...new Set([...wanted.values()].flat())];
    if (keys.length === 0) return items;
    const members = await this.prisma.communityProfile.findMany({
      where: {
        handleKey: { in: keys },
        user: this.access.visibleAuthor(viewerId),
      },
      select: { handleKey: true },
    });
    const known = new Set(members.map((m) => m.handleKey));
    for (const [text, cited] of wanted) {
      text.mentions = cited.filter((key) => known.has(key));
    }
    return items;
  }

  private async view(viewerId: string, postId: string): Promise<PostView> {
    const [post] = await this.withMentions(
      [
        this.presenter.post(
          await this.readablePost(viewerId, postId),
          viewerId,
        ),
      ],
      viewerId,
    );
    return post;
  }

  // -------------------------------------------------------------------------
  // Détail
  // -------------------------------------------------------------------------

  /** Publication lisible par `viewerId`, sinon 404 (masquée, bloquée, inexistante). */
  private async readablePost(viewerId: string, postId: string) {
    const row = await this.prisma.communityPost.findFirst({
      where: {
        id: postId,
        OR: [{ authorId: viewerId }, this.visiblePosts(viewerId)],
      },
      select: this.selectFor(viewerId),
    });
    if (!row) throw notFound();
    return row;
  }

  /**
   * Publication pour un lecteur, ou, si elle lui est cachée, pour un opérateur (adresse vérifiée) :
   * il doit lire un contenu masqué, dans son contexte, avant de décider.
   */
  private async postFor(viewer: MediaViewer, postId: string) {
    try {
      return {
        row: await this.readablePost(viewer.id, postId),
        operatorView: false,
      };
    } catch (error) {
      if (!isOperator(viewer) || viewer.emailVerified !== true) throw error;
      const row = await this.prisma.communityPost.findUnique({
        where: { id: postId },
        select: this.selectFor(viewer.id),
      });
      if (!row) throw error;
      return { row, operatorView: true };
    }
  }

  async getPost(
    viewer: MediaViewer,
    postId: string,
  ): Promise<
    PostView & {
      operatorView: boolean;
      decisionId: string | null;
      comments: Page<CommentView>;
    }
  > {
    await this.access.loadActor(viewer.id);
    const { row, operatorView } = await this.postFor(viewer, postId);
    const comments = await this.commentPage(
      viewer.id,
      postId,
      row.helpfulCommentId,
      undefined,
      COMMENTS_PAGE_SIZE,
      operatorView,
    );
    const [post] = await this.withMentions(
      [this.presenter.post(row, viewer.id)],
      viewer.id,
    );
    return {
      ...post,
      operatorView,
      decisionId:
        row.authorId === viewer.id && row.status !== 'VISIBLE'
          ? await this.hidingDecision(viewer.id, postId)
          : null,
      comments,
    };
  }

  /** Décision qui masque la publication : son auteur y lit les motifs et peut la contester. */
  private async hidingDecision(
    authorId: string,
    postId: string,
  ): Promise<string | null> {
    const decision = await this.prisma.communityModerationAction.findFirst({
      where: {
        subjectId: authorId,
        targetType: 'POST',
        targetId: postId,
        action: { in: ['HIDE', 'AUTO_HIDE'] },
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
    return decision?.id ?? null;
  }

  async listComments(
    viewer: MediaViewer,
    postId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<Page<CommentView>> {
    await this.access.loadActor(viewer.id);
    const { row, operatorView } = await this.postFor(viewer, postId);
    return this.commentPage(
      viewer.id,
      postId,
      row.helpfulCommentId,
      cursor,
      limit,
      operatorView,
    );
  }

  private visibleComments(viewerId: string): Prisma.CommunityCommentWhereInput {
    return {
      OR: [
        { authorId: viewerId },
        { status: 'VISIBLE', author: this.access.visibleAuthor(viewerId) },
      ],
    };
  }

  /** Commentaires racines (chronologiques, curseur) avec leurs réponses visibles. */
  private async commentPage(
    viewerId: string,
    postId: string,
    helpfulCommentId: string | null,
    cursor: string | undefined,
    limit: number,
    operatorView: boolean,
  ): Promise<Page<CommentView>> {
    const readable = operatorView ? {} : this.visibleComments(viewerId);
    const rows = await this.prisma.communityComment.findMany({
      where: {
        AND: [
          { postId, parentId: null },
          readable,
          afterCursor(decodeCursor(cursor), 'asc'),
        ],
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: limit + 1,
      select: {
        ...commentSelect,
        replies: {
          where: readable,
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          take: REPLIES_PER_COMMENT,
          select: commentSelect,
        },
      },
    });
    const page = paginate(rows, limit);
    return {
      items: await this.withMentions(
        page.items.map((c) => ({
          ...this.presenter.comment(
            c as CommentRow,
            viewerId,
            helpfulCommentId,
          ),
          replies: c.replies.map((r) =>
            this.presenter.comment(r, viewerId, helpfulCommentId),
          ),
        })),
        viewerId,
      ),
      nextCursor: page.nextCursor,
    };
  }

  // -------------------------------------------------------------------------
  // Écriture
  // -------------------------------------------------------------------------

  /** Un texte qui cite beaucoup de monde dérange beaucoup de monde. */
  private assertFewMentions(body: string): void {
    if (mentionedKeys(body).length > MENTIONS_MAX) {
      throw badRequest(
        CommunityErrorCode.TOO_MANY_MENTIONS,
        `A text mentions at most ${MENTIONS_MAX} members.`,
      );
    }
  }

  /** Légende ou question nettoyée : un texte qui n'affiche rien vaut une absence de texte. */
  private postBody(
    type: CommunityPostType,
    raw: string | undefined,
    accountCreatedAt: Date,
  ): string {
    const text = cleanText(raw);
    const body = hasVisibleText(text) ? text : '';
    if (type === CommunityPostType.QUESTION && !body) {
      throw badRequest('COMMUNITY_BODY_REQUIRED', 'A question needs a text.');
    }
    this.access.assertLinksAllowed(body, accountCreatedAt);
    this.assertFewMentions(body);
    return body;
  }

  private commentBody(raw: string, accountCreatedAt: Date): string {
    const body = cleanText(raw);
    if (!hasVisibleText(body)) {
      throw badRequest('COMMUNITY_BODY_REQUIRED', 'A comment needs a text.');
    }
    this.access.assertLinksAllowed(body, accountCreatedAt);
    this.assertFewMentions(body);
    return body;
  }

  async createPost(userId: string, dto: CreatePostDto): Promise<PostView> {
    const actor = await this.access.requirePublisher(userId);
    const body = this.postBody(dto.type, dto.body, actor.createdAt);

    const mediaIds = dto.mediaIds ?? [];
    const rawAlts = dto.mediaAlts ?? [];
    if (rawAlts.length > mediaIds.length) {
      throw badRequest(
        CommunityErrorCode.INVALID_MEDIA,
        'More alternative texts than images.',
      );
    }
    // Même modération que la légende : texte nettoyé, liens refusés aux comptes récents.
    const alts = mediaIds.map((_id, i) => {
      const alt = cleanAlt(rawAlts[i]);
      this.access.assertLinksAllowed(alt ?? '', actor.createdAt);
      return alt;
    });
    const [min, max] =
      dto.type === CommunityPostType.PHOTO
        ? [PHOTO_POST_MIN_MEDIA, PHOTO_POST_MAX_MEDIA]
        : [0, QUESTION_POST_MAX_MEDIA];
    if (mediaIds.length < min || mediaIds.length > max) {
      throw badRequest(
        CommunityErrorCode.INVALID_MEDIA,
        `A ${dto.type.toLowerCase()} post takes ${min} to ${max} image(s).`,
      );
    }
    const owned = await this.prisma.communityMedia.count({
      where: {
        id: { in: mediaIds },
        ownerId: userId,
        postId: null,
        avatarOf: { is: null },
      },
    });
    if (owned !== mediaIds.length) {
      throw badRequest(
        CommunityErrorCode.INVALID_MEDIA,
        'Unknown or already used image.',
      );
    }

    const topic = await this.topicOf(userId, dto);
    const speciesCategory =
      dto.speciesCategory ??
      (topic ? toCommunityCategory(topic.category) : null);

    const post = await this.access.withRateLimit(
      userId,
      'posts',
      postsPerHour(),
      HOUR_MS,
      async (tx) => {
        const created = await tx.communityPost.create({
          data: {
            authorId: userId,
            type: dto.type,
            body,
            speciesCategory,
            speciesId: topic?.speciesId ?? null,
            animalId: dto.animalId ?? null,
          },
          select: { id: true },
        });
        for (const [position, id] of mediaIds.entries()) {
          const res = await tx.communityMedia.updateMany({
            where: { id, ownerId: userId, postId: null },
            data: { postId: created.id, position, alt: alts[position] },
          });
          if (res.count !== 1) {
            throw badRequest(
              CommunityErrorCode.INVALID_MEDIA,
              'Unknown or already used image.',
            );
          }
        }
        return created;
      },
    );
    await this.activity.mentioned({
      keys: mentionedKeys(body),
      actorId: userId,
      postId: post.id,
    });
    return this.view(userId, post.id);
  }

  /** Thème de la publication : l'espèce de l'animal montré, sinon celle que l'auteur a choisie. */
  private async topicOf(
    userId: string,
    dto: CreatePostDto,
  ): Promise<{ speciesId: number; category: string } | null> {
    const select = { speciesId: true, category: true };
    if (dto.animalId) {
      // Seule lecture d'un animal : appartenance + espèce (jamais le carnet).
      const animal = await this.prisma.animal.findFirst({
        where: { id: dto.animalId, userId },
        select: { speciesProfile: { select } },
      });
      if (!animal) throw notFound('Animal not found');
      return animal.speciesProfile;
    }
    if (dto.speciesId === undefined) return null;
    const species = await this.prisma.speciesProfile.findUnique({
      where: { speciesId: dto.speciesId },
      select,
    });
    if (!species) throw notFound('Species not found');
    return species;
  }

  /** Suppression par l'auteur : la publication, ses commentaires, ses images (fichiers compris). */
  async deletePost(userId: string, postId: string): Promise<void> {
    const post = await this.prisma.communityPost.findFirst({
      where: { id: postId, authorId: userId },
      select: { id: true, media: { select: { key: true } } },
    });
    if (!post) throw notFound();
    await this.prisma.communityPost.delete({ where: { id: postId } });
    await closeOrphanReports(this.prisma);
    await this.media.purgeKeys(post.media.map((m) => m.key));
  }

  /**
   * Modification par l'auteur : texte et descriptions d'images, jamais les images ni l'animal.
   * Impossible tant que la publication est masquée ou signalée (l'opérateur juge ce qui a été
   * signalé). Une modification rouvre l'examen : un avis de modération valait pour l'ancien texte.
   */
  async updatePost(
    userId: string,
    postId: string,
    dto: UpdatePostDto,
  ): Promise<PostView> {
    const actor = await this.access.requirePublisher(userId);
    const post = await this.prisma.communityPost.findFirst({
      where: { id: postId, authorId: userId },
      select: {
        type: true,
        body: true,
        media: {
          orderBy: { position: 'asc' },
          select: { id: true, alt: true },
        },
      },
    });
    if (!post) throw notFound();
    const body =
      dto.body === undefined
        ? post.body
        : this.postBody(post.type, dto.body, actor.createdAt);
    if ((dto.mediaAlts?.length ?? 0) > post.media.length) {
      throw badRequest(
        CommunityErrorCode.INVALID_MEDIA,
        'More alternative texts than images.',
      );
    }
    const alts = post.media.map((m, i) => {
      if (dto.mediaAlts?.[i] === undefined) return m.alt;
      const alt = cleanAlt(dto.mediaAlts[i]);
      this.access.assertLinksAllowed(alt ?? '', actor.createdAt);
      return alt;
    });
    const changed =
      body !== post.body || alts.some((alt, i) => alt !== post.media[i].alt);
    if (changed) {
      await this.access.withRateLimit(
        userId,
        'edits',
        EDITS_PER_HOUR,
        HOUR_MS,
        async (tx) => {
          const res = await tx.communityPost.updateMany({
            where: { id: postId, authorId: userId, ...EDITABLE },
            data: { body, editedAt: new Date(), reviewedAt: null },
          });
          if (res.count !== 1) throw editLocked();
          for (const [i, media] of post.media.entries()) {
            if (alts[i] === media.alt) continue;
            await tx.communityMedia.update({
              where: { id: media.id },
              data: { alt: alts[i] },
            });
          }
        },
      );
      await this.activity.mentioned({
        keys: addedMentions(post.body, body),
        actorId: userId,
        postId,
      });
    }
    return this.view(userId, postId);
  }

  /** « J'aime » idempotent : un second appel ne change rien. */
  async like(
    userId: string,
    postId: string,
  ): Promise<{ liked: true; likeCount: number }> {
    await this.access.requireMember(userId);
    const post = await this.readableVisiblePost(userId, postId);
    const created = await this.prisma.communityReaction.createMany({
      data: [{ postId, userId }],
      skipDuplicates: true,
    });
    if (created.count > 0) {
      await this.activity.liked(postId, post.authorId, userId);
    }
    return {
      liked: true,
      likeCount: await this.prisma.communityReaction.count({
        where: { postId },
      }),
    };
  }

  async unlike(
    userId: string,
    postId: string,
  ): Promise<{ liked: false; likeCount: number }> {
    await this.access.loadActor(userId);
    const removed = await this.prisma.communityReaction.deleteMany({
      where: { postId, userId },
    });
    if (removed.count > 0) await this.activity.unliked(postId, userId);
    return {
      liked: false,
      likeCount: await this.prisma.communityReaction.count({
        where: { postId },
      }),
    };
  }

  /** Publication visible (statut VISIBLE même pour l'auteur) et non bloquée, sinon 404. */
  private async readableVisiblePost(viewerId: string, postId: string) {
    const post = await this.prisma.communityPost.findFirst({
      where: {
        id: postId,
        status: 'VISIBLE',
        OR: [
          { authorId: viewerId },
          { author: this.access.visibleAuthor(viewerId) },
        ],
      },
      select: { id: true, authorId: true, type: true },
    });
    if (!post) throw notFound();
    return post;
  }

  async createComment(
    userId: string,
    postId: string,
    dto: CreateCommentDto,
  ): Promise<CommentView> {
    const actor = await this.access.requirePublisher(userId);
    const post = await this.readableVisiblePost(userId, postId);
    const body = this.commentBody(dto.body, actor.createdAt);

    let parent: { id: string; authorId: string } | null = null;
    if (dto.parentId) {
      parent = await this.prisma.communityComment.findFirst({
        where: {
          AND: [
            { id: dto.parentId, postId, parentId: null, status: 'VISIBLE' },
            this.visibleComments(userId),
          ],
        },
        select: { id: true, authorId: true },
      });
      if (!parent) {
        throw badRequest(
          'COMMUNITY_INVALID_PARENT',
          'Replies are only possible on a visible top-level comment of this post.',
        );
      }
    }
    const comment = await this.access.withRateLimit(
      userId,
      'comments',
      commentsPerMinute(),
      MINUTE_MS,
      (tx) =>
        tx.communityComment.create({
          data: {
            postId,
            authorId: userId,
            parentId: dto.parentId ?? null,
            body,
          },
          select: commentSelect,
        }),
    );
    await this.activity.commented({
      id: comment.id,
      authorId: userId,
      postId,
      postAuthorId: post.authorId,
      parent,
    });
    await this.activity.mentioned({
      keys: mentionedKeys(body),
      actorId: userId,
      postId,
      commentId: comment.id,
      // Déjà prévenus de cette réponse.
      except: [post.authorId, ...(parent ? [parent.authorId] : [])],
    });
    const [view] = await this.withMentions(
      [this.presenter.comment(comment, userId, null)],
      userId,
    );
    return view;
  }

  /** Modification d'une réponse par son auteur : mêmes règles que pour une publication. */
  async updateComment(
    userId: string,
    commentId: string,
    dto: UpdateCommentDto,
  ): Promise<CommentView> {
    const actor = await this.access.requirePublisher(userId);
    const comment = await this.prisma.communityComment.findFirst({
      where: { id: commentId, authorId: userId },
      select: {
        body: true,
        postId: true,
        parent: { select: { authorId: true } },
        post: { select: { helpfulCommentId: true, authorId: true } },
      },
    });
    if (!comment) throw notFound();
    const body = this.commentBody(dto.body, actor.createdAt);
    if (body !== comment.body) {
      await this.access.withRateLimit(
        userId,
        'edits',
        EDITS_PER_HOUR,
        HOUR_MS,
        async (tx) => {
          const res = await tx.communityComment.updateMany({
            where: { id: commentId, authorId: userId, ...EDITABLE },
            data: { body, editedAt: new Date(), reviewedAt: null },
          });
          if (res.count !== 1) throw editLocked();
        },
      );
      await this.activity.mentioned({
        keys: addedMentions(comment.body, body),
        actorId: userId,
        postId: comment.postId,
        commentId,
        except: [
          comment.post.authorId,
          ...(comment.parent ? [comment.parent.authorId] : []),
        ],
      });
    }
    const row = await this.prisma.communityComment.findUniqueOrThrow({
      where: { id: commentId },
      select: commentSelect,
    });
    const [view] = await this.withMentions(
      [this.presenter.comment(row, userId, comment.post.helpfulCommentId)],
      userId,
    );
    return view;
  }

  async deleteComment(userId: string, commentId: string): Promise<void> {
    const comment = await this.prisma.communityComment.findFirst({
      where: { id: commentId, authorId: userId },
      select: { id: true, replies: { select: { id: true } } },
    });
    if (!comment) throw notFound();
    await this.activity.detachComments([
      comment.id,
      ...comment.replies.map((r) => r.id),
    ]);
    await this.prisma.communityComment.deleteMany({
      where: { id: commentId, authorId: userId },
    });
    await closeOrphanReports(this.prisma);
  }

  /** « Réponse utile » : réservée à l'auteur d'une question, un commentaire à la fois. */
  async markHelpful(
    userId: string,
    commentId: string,
    helpful: boolean,
  ): Promise<{ postId: string; helpfulCommentId: string | null }> {
    await this.access.requireMember(userId);
    const comment = await this.prisma.communityComment.findUnique({
      where: { id: commentId },
      select: {
        id: true,
        status: true,
        authorId: true,
        post: {
          select: {
            id: true,
            authorId: true,
            type: true,
            helpfulCommentId: true,
          },
        },
      },
    });
    if (!comment) throw notFound();
    const { post } = comment;
    if (post.authorId !== userId) {
      throw forbidden(
        'COMMUNITY_NOT_POST_AUTHOR',
        'Only the author of the question can mark a helpful answer.',
      );
    }
    if (post.type !== CommunityPostType.QUESTION) {
      throw badRequest(
        'COMMUNITY_NOT_A_QUESTION',
        'Only questions have a helpful answer.',
      );
    }
    if (helpful && comment.status !== 'VISIBLE') throw notFound();
    let helpfulCommentId = post.helpfulCommentId;
    if (helpful) helpfulCommentId = comment.id;
    else if (post.helpfulCommentId === comment.id) helpfulCommentId = null;
    await this.prisma.communityPost.update({
      where: { id: post.id },
      data: { helpfulCommentId },
    });
    if (helpful && post.helpfulCommentId !== comment.id) {
      await this.activity.markedHelpful({
        commentId: comment.id,
        commentAuthorId: comment.authorId,
        postId: post.id,
        actorId: userId,
      });
    }
    return { postId: post.id, helpfulCommentId };
  }
}

/** Fil « Abonnements » : publications des membres suivis et des thèmes suivis. */
function followedBy(viewerId: string): Prisma.CommunityPostWhereInput {
  return {
    OR: [
      { author: { communityFollowers: { some: { followerId: viewerId } } } },
      { species: { communityTopicFollows: { some: { userId: viewerId } } } },
    ],
  };
}

/** Membres cités par la correction d'un texte, et pas encore avant elle. */
function addedMentions(before: string, after: string): string[] {
  const known = new Set(mentionedKeys(before));
  return mentionedKeys(after).filter((key) => !known.has(key));
}

/** Contenu modifiable : visible, et sans signalement en attente. */
const EDITABLE = {
  status: 'VISIBLE' as const,
  reports: { none: { status: 'OPEN' as const } },
};

/** Le motif exact (masqué ou signalé) n'est pas dit : l'auteur n'a pas à savoir qu'on l'a signalé. */
function editLocked() {
  return conflict(
    CommunityErrorCode.EDIT_LOCKED,
    'This content is being reviewed and cannot be changed for now.',
  );
}

/**
 * Recherche simple : chaque mot doit figurer dans le texte, le pseudo de l'auteur ou le nom de
 * l'espèce du thème.
 */
function searchTerms(q: string | undefined): Prisma.CommunityPostWhereInput[] {
  // Nettoyé comme le texte enregistré : même forme Unicode, aucun caractère de contrôle.
  return cleanText(q)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, SEARCH_MAX_TERMS)
    .map((term) => {
      const contains = {
        contains: literal(term.replace(/^@/, '') || term),
        mode: 'insensitive' as const,
      };
      return {
        OR: [
          { body: contains },
          { author: { communityProfile: { handle: contains } } },
          {
            species: {
              OR: [
                { commonNameFr: contains },
                { scientificName: contains },
                { names: { some: { name: contains } } },
              ],
            },
          },
        ],
      };
    });
}
