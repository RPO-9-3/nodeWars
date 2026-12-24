package main

import "github.com/redis/go-redis/v9"

// Change both player snapshots atomically and preserve the original room deadline.
var changeLobby = redis.NewScript(timerHelpers + `
local raw = redis.call('GET', KEYS[1])
if not raw then return {404,'null'} end
local room = cjson.decode(raw)
local id = tonumber(ARGV[1])
if room.code ~= ARGV[2] or (id ~= room.ownerId and id ~= room.guestId) then
  return {409,'null'}
end
local key = 'nodewars:room:' .. room.code
local owner = 'nodewars:waiting:' .. room.ownerId
local guest = room.guestId and 'nodewars:waiting:' .. room.guestId
local ttl = redis.call('PTTL',key)
if ttl <= 0 or redis.call('GET',key) ~= raw then return {404,'null'} end
local function remove(player)
  if player and redis.call('GET',player) == raw then
    redis.call('DEL',player)
    redis.call('PUBLISH',player,'changed')
  end
end
local leaving = ARGV[3] == 'leave'
if room.status == 'finished' then
  if not leaving then return {409,raw} end
  -- Each player can dismiss the result independently.
  remove(KEYS[1])
  if redis.call('GET',owner) ~= raw and redis.call('GET',guest) ~= raw then
    redis.call('DEL',key)
  end
  return {200,'null'}
elseif ARGV[3] == 'surrender' then
  if room.status ~= 'playing' or room.match.id ~= ARGV[5] then return {409,raw} end
  conclude(room,id)
elseif leaving then
  if room.status == 'playing' then return {409,raw} end
  redis.call('ZREM',queue,key)
  remove(guest)
  if id == room.ownerId then
    remove(owner)
    redis.call('DEL',key)
    return {200,'null'}
  end
  room.match = nil
  room.guestId, room.guestName, guest = nil, nil, nil
  room.ownerReady, room.guestReady, room.status = false, false, 'waiting'
elseif ARGV[3] == 'pass' or ARGV[3] == 'capture' or ARGV[3] == 'fortify' then
  local m = room.match
  if room.status ~= 'playing' or not m or (m.deadline and m.deadline <= now) or m.id ~= ARGV[5] or m.turn ~= tonumber(ARGV[6]) or m.activeId ~= id then
    return {409,raw}
  end
  if ARGV[3] ~= 'pass' then
    local side = id == room.ownerId and 'home' or 'away'
    local target, index
    for i,node in ipairs(m.nodes) do
      if node.id == ARGV[7] then
        target, index = node, i - 1
        break
      end
    end
    if not target or target.base ~= 'neutral' then return {422,raw} end
    if ARGV[3] == 'fortify' then
      if target.control ~= side or target.shield then return {422,raw} end
      target.shield = true
    else
      if target.control == side then return {422,raw} end
      -- Link indices start at zero, Lua arrays start at one.
      local adjacent = false
      for _,edge in ipairs(m.links) do
        local other
        if edge[1] == index then other = edge[2]
        elseif edge[2] == index then other = edge[1] end
        if other then
          local node = m.nodes[other + 1]
          if (node.control or node.base) == side then
            adjacent = true
            break
          end
        end
      end
      if not adjacent then return {422,raw} end
      if target.shield then
        target.shield = nil
      else
        target.control = side
      end
    end
  end
  advance(room,false)
else
  if not guest or room.status ~= 'ready' then return {409,'null'} end
  local flag = id == room.ownerId and 'ownerReady' or 'guestReady'
  room[flag] = ARGV[3] == 'ready'
  if room.ownerReady and room.guestReady then
    -- Leave time for sixty turns even when the invitation is about to expire.
    if ttl < 420000 and ARGV[8] then
      ttl = 420000
      room.expiresAt = ARGV[8]
    end
    room.status = 'playing'
    room.match = cjson.decode(ARGV[4])
    room.match.activeId = room.ownerId
  end
end
local updated = save(room,key,ttl)
return {200,leaving and 'null' or updated}
`)
