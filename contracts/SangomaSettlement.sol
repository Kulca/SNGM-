// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/**
 * SangomaSettlement
 *
 * Batched on-chain settlement for the Sangoma matching engine.
 * Trades match off-chain; the owner (the settlement service key) submits a batch
 * of TradeRecords in a single transaction. Each trade emits a TradeSettled event
 * and the batch ends with BatchSettled, giving every trade a verifiable receipt.
 *
 * - Owner only
 * - Reentrancy guarded
 * - A batchId can only ever be settled once (duplicate batchId reverts)
 */
contract SangomaSettlement {
    struct TradeRecord {
        bytes32 marketId;
        address buyer;
        address seller;
        uint256 priceMicro;
        uint256 sizeMicro;
        uint256 feeMicro;
    }

    address public owner;
    uint256 public batchCount;

    /// @notice batchId => settled
    mapping(bytes32 => bool) public batchSettled;

    event TradeSettled(
        bytes32 indexed batchId,
        uint256 index,
        bytes32 indexed marketId,
        address buyer,
        address seller,
        uint256 priceMicro,
        uint256 sizeMicro,
        uint256 feeMicro
    );

    event BatchSettled(bytes32 indexed batchId, uint256 count);

    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    error NotOwner();
    error DuplicateBatch(bytes32 batchId);
    error EmptyBatch();
    error ReentrantCall();
    error ZeroAddress();

    uint256 private _lock = 1;

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier nonReentrant() {
        if (_lock != 1) revert ReentrantCall();
        _lock = 2;
        _;
        _lock = 1;
    }

    constructor() {
        owner = msg.sender;
        emit OwnershipTransferred(address(0), msg.sender);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }

    /**
     * @notice Settle a batch of matched trades in one transaction.
     * @param batchId unique identifier of the batch; reverts if already settled
     * @param trades  trades to settle, in engine order
     */
    function settleBatch(bytes32 batchId, TradeRecord[] calldata trades)
        external
        onlyOwner
        nonReentrant
    {
        if (batchSettled[batchId]) revert DuplicateBatch(batchId);
        uint256 count = trades.length;
        if (count == 0) revert EmptyBatch();

        batchSettled[batchId] = true;
        batchCount += 1;

        for (uint256 i = 0; i < count; ++i) {
            TradeRecord calldata t = trades[i];
            emit TradeSettled(
                batchId,
                i,
                t.marketId,
                t.buyer,
                t.seller,
                t.priceMicro,
                t.sizeMicro,
                t.feeMicro
            );
        }

        emit BatchSettled(batchId, count);
    }
}
