import java.util.*;

class Solution {
    public int bestRound(TreeNode root) {
        List<TreeNode> round = List.of(root);
        int best = 0;
        long most = Long.MIN_VALUE;
        for (int number = 1; !round.isEmpty(); number++) {
            long points = 0;
            List<TreeNode> next = new ArrayList<>();
            for (TreeNode question : round) {
                points += question.val;
                if (question.left != null) next.add(question.left);
                if (question.right != null) next.add(question.right);
            }
            if (points > most) {
                most = points;
                best = number;
            }
            round = next;
        }
        return best;
    }
}
