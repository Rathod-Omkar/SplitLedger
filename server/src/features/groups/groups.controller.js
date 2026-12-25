import * as groupsService from './groups.service.js';

export async function list(req, res, next) {
  try {
    const groups = await groupsService.getUserGroups(req.user.id, req.app.locals.db);
    res.json({ groups });
  } catch (err) {
    next(err);
  }
}

export async function activity(req, res, next) {
  try {
    const activity = await groupsService.getRecentActivity(req.user.id, req.app.locals.db);
    res.json({ activity });
  } catch (err) {
    next(err);
  }
}

export async function create(req, res, next) {
  try {
    const group = await groupsService.createGroup(
      { name: req.body.name, userId: req.user.id },
      req.app.locals.db
    );
    res.status(201).json({ group });
  } catch (err) {
    next(err);
  }
}

export async function getOne(req, res, next) {
  try {
    const data = await groupsService.getGroupDetails(
      { groupId: req.params.groupId, userId: req.user.id },
      req.app.locals.db
    );
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function addMember(req, res, next) {
  try {
    const member = await groupsService.addMember(
      {
        groupId: req.params.groupId,
        requesterId: req.user.id,
        displayName: req.body.displayName,
        email: req.body.email,
      },
      req.app.locals.db
    );
    res.status(201).json({ member });
  } catch (err) {
    next(err);
  }
}

export async function remove(req, res, next) {
  try {
    const result = await groupsService.deleteGroupPermanently(
      {
        groupId: req.params.groupId,
        userId: req.user.id,
        confirmName: req.body?.confirmName,
      },
      req.app.locals.db
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function removeMember(req, res, next) {
  try {
    const result = await groupsService.removeMember(
      {
        groupId: req.params.groupId,
        requesterId: req.user.id,
        memberId: req.params.memberId,
      },
      req.app.locals.db
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
}
