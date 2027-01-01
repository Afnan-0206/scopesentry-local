import { Router, Request, Response, NextFunction } from 'express';
import { assessScope, CompareRequestInputSchema } from '@scopesentry/shared';
import { validateBody } from '../middleware/validate.middleware.js';

export const compareRouter = Router();

compareRouter.post('/', validateBody(CompareRequestInputSchema),
  (req: Request, res: Response, next: NextFunction) => {
    try {
      res.json(assessScope(req.body, 'local'));
    } catch (err) {
      next(err);
    }
  }
);
