import { Test, TestingModule } from '@nestjs/testing';
import { CommentRepo } from '@docmost/db/repos/comment/comment.repo';
import { CommentService } from './comment.service';

describe('CommentService', () => {
  let service: CommentService;
  const commentRepo = { findById: jest.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [CommentService, { provide: CommentRepo, useValue: commentRepo }],
    }).useMocker(() => ({})).compile();

    service = module.get<CommentService>(CommentService);
  });

  it('loads the comment with its creator and resolver', async () => {
    const comment = {
      id: 'comment', creatorId: 'author', creator: { id: 'author', name: 'Author', avatarUrl: null },
    };
    commentRepo.findById.mockResolvedValue(comment);

    expect(await service.findById(comment.id)).toEqual(comment);
    expect(commentRepo.findById).toHaveBeenCalledWith(comment.id, { includeCreator: true, includeResolvedBy: true });
  });
});
